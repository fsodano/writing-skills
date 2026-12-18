#!/usr/bin/env node
// Run the writing-skill evaluation against local OpenCode models.
//
// Usage:
//   node evals/run.mjs --models opencode/claude-sonnet-5-5,opencode/gpt-5.5 \
//     --conditions baseline,skill --out evals/runs/pilot \
//     [--tasks all|id1,id2] [--concurrency 6] [--judge opencode/claude-sonnet-5-5]
//     [--phase all|generate|judge] [--repeat 1]
//
// Requires the `opencode` CLI with an authenticated provider and sqlite3 for
// copying the provider credential into a clean temporary home. Generation and
// judging cache to --out so reruns skip completed calls.
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { tasks } from "./dataset.mjs";
import {
  buildPrompt,
  callModel,
  cleanupHome,
  loadSkill,
  prepareHome,
  scoreOutput,
  stripOuterFence,
} from "./lib.mjs";
import { judgePair } from "./judge.mjs";

const args = process.argv.slice(2);
function flag(name, fallback) {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
}
const models = flag("models", "opencode/claude-sonnet-5-5,opencode/gpt-5.5,opencode-go/gemini-4-argon").split(",").filter(Boolean);
const conditions = flag("conditions", "baseline,skill").split(",").filter(Boolean);
const outDir = flag("out", join("evals", "runs", "latest"));
const taskFilter = flag("tasks", "all");
const concurrency = Number(flag("concurrency", "6"));
const judgeModel = flag("judge", "");
const phase = flag("phase", "all");
const repeat = Number(flag("repeat", "1"));

const selected = taskFilter === "all"
  ? tasks
  : tasks.filter((t) => taskFilter.split(",").includes(t.id));

const slug = (s) => s.replace(/[^a-zA-Z0-9._-]+/g, "_");

function readJson(path, fallback) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJson(path, value) {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, JSON.stringify(value, null, 2));
}

async function pool(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      results[i] = await worker(items[i], i);
    }
  });
  await Promise.all(runners);
  return results;
}

const homes = [];
function makeHomes(n) {
  for (let i = 0; i < n; i++) homes.push(prepareHome());
}
let homeCursor = 0;
async function withHome(fn) {
  const home = homes[homeCursor++ % homes.length];
  return fn(home);
}

const skill = loadSkill();
const genDir = join(outDir, "generations");
const judgeDir = join(outDir, "judgments");

async function generateAll() {
  const jobs = [];
  for (const model of models) {
    for (const condition of conditions) {
      for (const task of selected) {
        for (let r = 0; r < repeat; r++) {
          jobs.push({ model, condition, task, repeat: r });
        }
      }
    }
  }
  let completed = 0;
  await pool(jobs, concurrency, async ({ model, condition, task, repeat: r }) => {
    const file = join(
      genDir, slug(model), condition,
      r === 0 ? `${task.id}.json` : `${task.id}.r${r}.json`,
    );
    const cached = readJson(file, null);
    if (cached && !cached.error && cached.text) {
      completed++;
      return cached;
    }
    const prompt = buildPrompt(task, condition === "skill" ? skill : "");
    const result = await withHome((home) =>
      callModel({ model, prompt, home, timeoutMs: 240_000, retries: 2 }),
    );
    const text = stripOuterFence(result.text ?? "");
    const record = {
      taskId: task.id,
      category: task.category,
      model,
      condition,
      repeat: r,
      text,
      error: result.error ?? null,
      durationMs: result.durationMs ?? null,
      tokens: result.tokens ?? null,
      cost: result.cost ?? null,
      score: text ? scoreOutput(task, text, homes[0]) : null,
    };
    writeJson(file, record);
    completed++;
    const state = record.error ? `ERROR ${record.error}` : record.score.floorPass ? "PASS" : `FAIL ${record.score.failures.length}`;
    console.log(`[${completed}/${jobs.length}] ${model} ${condition} ${task.id}: ${state}`);
    return record;
  });
}

async function judgeAll() {
  if (!judgeModel) return;
  const pairs = [];
  for (const model of models) {
    for (const task of selected) {
      pairs.push({ model, task });
    }
  }
  let completed = 0;
  await pool(pairs, concurrency, async ({ model, task }, index) => {
    const file = join(judgeDir, slug(model), `${task.id}.json`);
    const cached = readJson(file, null);
    if (cached && !cached.error) {
      completed++;
      return cached;
    }
    const base = readJson(join(genDir, slug(model), "baseline", `${task.id}.json`), null);
    const sk = readJson(join(genDir, slug(model), "skill", `${task.id}.json`), null);
    if (!base?.text || !sk?.text) {
      completed++;
      return null;
    }
    // Deterministic blind order from task id and model.
    const seed = [...`${model}:${task.id}`].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
    const swap = seed % 2 === 1;
    const judgment = await withHome((home) =>
      judgePair({ task, baseline: base.text, skill: sk.text, model: judgeModel, home, swap }),
    );
    const record = { taskId: task.id, category: task.category, model, judgeModel, ...judgment };
    writeJson(file, record);
    completed++;
    const status = record.error ? `ERROR ${record.error}` : `winner=${record.winner}`;
    console.log(`[judge ${completed}/${pairs.length}] ${model} ${task.id}: ${status}`);
    return record;
  });
}

function summarize() {
  const summary = { models: {}, categories: {} };
  for (const model of models) {
    const entry = {
      baseline: { n: 0, floorPass: 0, docClean: 0, bannedFindings: 0, totalFindings: 0, failures: 0, words: 0 },
      skill: { n: 0, floorPass: 0, docClean: 0, bannedFindings: 0, totalFindings: 0, failures: 0, words: 0 },
      judge: { n: 0, skillWins: 0, baselineWins: 0, ties: 0, errors: 0, skillOverall: 0, baselineOverall: 0 },
    };
    for (const task of selected) {
      for (const condition of ["baseline", "skill"]) {
        const rec = readJson(join(genDir, slug(model), condition, `${task.id}.json`), null);
        if (!rec) continue;
        const e = entry[condition];
        e.n++;
        if (!rec.error && rec.score?.floorPass) e.floorPass++;
        if (rec.score) {
          if (rec.score.docFindings === 0) e.docClean++;
          e.bannedFindings += rec.score.bannedFindings ?? 0;
          e.totalFindings += rec.score.docFindings ?? 0;
          e.failures += rec.score.failures.length ?? 0;
          e.words += rec.score.words ?? 0;
        }
      }
      const j = readJson(join(judgeDir, slug(model), `${task.id}.json`), null);
      if (j) {
        const ej = entry.judge;
        ej.n++;
        if (j.error) ej.errors++;
        else {
          if (j.winner === "skill") ej.skillWins++;
          else if (j.winner === "baseline") ej.baselineWins++;
          else ej.ties++;
          ej.skillOverall += j.scores.skill.overall;
          ej.baselineOverall += j.scores.baseline.overall;
        }
      }
    }
    summary.models[model] = entry;
  }
  // Per-category judge wins for each model.
  for (const task of selected) {
    const c = (summary.categories[task.category] ??= {
      baselineFloor: 0, skillFloor: 0, baselineN: 0, skillN: 0,
      skillWins: 0, baselineWins: 0, ties: 0,
    });
    for (const model of models) {
      for (const condition of ["baseline", "skill"]) {
        const rec = readJson(join(genDir, slug(model), condition, `${task.id}.json`), null);
        if (!rec) continue;
        c[`${condition}N`]++;
        if (rec.score?.floorPass) c[`${condition}Floor`]++;
      }
      const j = readJson(join(judgeDir, slug(model), `${task.id}.json`), null);
      if (j && !j.error) {
        if (j.winner === "skill") c.skillWins++;
        else if (j.winner === "baseline") c.baselineWins++;
        else c.ties++;
      }
    }
  }
  writeJson(join(outDir, "summary.json"), summary);
  writeFileSync(join(outDir, "summary.md"), renderSummary(summary));
  console.log(`wrote ${join(outDir, "summary.md")}`);
}

function pct(a, b) {
  return b ? `${Math.round((100 * a) / b)}%` : "n/a";
}
function renderSummary(s) {
  const lines = ["# Writing-skill evaluation summary", ""];
  lines.push("## By model", "");
  lines.push("| Model | Condition | n | Floor pass | Doc-clean | Banned findings | Avg words |");
  lines.push("| :--- | :--- | ---: | ---: | ---: | ---: | ---: |");
  for (const [model, e] of Object.entries(s.models)) {
    for (const cond of ["baseline", "skill"]) {
      const c = e[cond];
      lines.push(
        `| ${model} | ${cond} | ${c.n} | ${pct(c.floorPass, c.n)} | ${pct(c.docClean, c.n)} | ${c.bannedFindings} | ${c.n ? Math.round(c.words / c.n) : 0} |`,
      );
    }
    const j = e.judge;
    if (j.n) {
      const scored = j.n - j.errors;
      lines.push(
        `| ${model} | judge | ${scored} | skill wins ${j.skillWins} | baseline wins ${j.baselineWins} | ties ${j.ties} | avg skill ${scored ? (j.skillOverall / scored).toFixed(2) : "n/a"} vs base ${scored ? (j.baselineOverall / scored).toFixed(2) : "n/a"} |`,
      );
    }
  }
  lines.push("", "## By category", "");
  lines.push("| Category | Baseline floor | Skill floor | Judge skill wins | Judge baseline wins | Ties |");
  lines.push("| :--- | ---: | ---: | ---: | ---: | ---: |");
  for (const [cat, c] of Object.entries(s.categories)) {
    lines.push(
      `| ${cat} | ${c.baselineFloor}/${c.baselineN} | ${c.skillFloor}/${c.skillN} | ${c.skillWins} | ${c.baselineWins} | ${c.ties} |`,
    );
  }
  return lines.join("\n") + "\n";
}

mkdirSync(outDir, { recursive: true });
if (phase === "all" || phase === "generate" || phase === "judge") {
  makeHomes(concurrency);
  try {
    if (phase !== "judge") await generateAll();
    if (phase !== "generate") await judgeAll();
    summarize();
  } finally {
    for (const home of homes) cleanupHome(home);
  }
}

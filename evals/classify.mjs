#!/usr/bin/env node
// Aggregate Jev classifications of evaluated responses.
//
// Jev (TypeSafe's System One model) is reached through the `classify` tool in
// the OpenCode/OpenChamber agent runtime, not from a shell script. For each
// candidate, call classify with the questions in `jev-questions.mjs` and save
// its answer object as:
//
//   <run>/classifications/<model>/<condition>/<task-id>.json
//   { "taskId": "...", "model": "...", "condition": "baseline"|"skill",
//     "answers": { "primary_quality": { "choice": "...", ... }, ... } }
//
// Then:
//
//   node evals/classify.mjs evals/runs/v2
//
// It writes <run>/classification-summary.md and prints the table. It reads
// only local files and calls no model.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const CHOICES = [
  "clear-and-complete",
  "missing-required-fact",
  "unsupported-or-invented-claim",
  "too-long",
  "machine-sounding",
  "poor-structure",
  "wrong-format",
];
const LENGTHS = ["too-short", "about-right", "too-long"];
const SCORES = ["poor", "weak", "ok", "good", "excellent"];

export function readClassifications(root) {
  const dir = join(root, "classifications");
  const rows = [];
  if (!existsSync(dir)) return rows;
  for (const model of readdirSync(dir)) {
    for (const condition of readdirSync(join(dir, model))) {
      for (const file of readdirSync(join(dir, model, condition))) {
        if (!file.endsWith(".json")) continue;
        const record = JSON.parse(readFileSync(join(dir, model, condition, file), "utf8"));
        rows.push({ model, condition, ...record, taskId: record.taskId ?? file.replace(/\.json$/, "") });
      }
    }
  }
  return rows;
}

export function aggregate(rows) {
  const groups = {};
  for (const row of rows) {
    const key = `${row.model} | ${row.condition}`;
    const g = (groups[key] ??= {
      n: 0,
      categories: Object.fromEntries(CHOICES.map((c) => [c, 0])),
      lengths: Object.fromEntries(LENGTHS.map((c) => [c, 0])),
      scores: Object.fromEntries(SCORES.map((c) => [c, 0])),
      followup: 0,
      keepsNumbers: 0,
      invents: 0,
    });
    g.n++;
    const a = row.answers ?? {};
    const category = a.primary_quality?.choice;
    if (category in g.categories) g.categories[category]++;
    const length = a.length_verdict?.choice;
    if (length in g.lengths) g.lengths[length]++;
    const score = a.overall_clarity?.score;
    if (Number.isInteger(score) && SCORES[score]) g.scores[SCORES[score]]++;
    if (a.reader_would_need_a_followup?.probability >= 0.5) g.followup++;
    if (a.keeps_source_numbers?.probability >= 0.5) g.keepsNumbers++;
    if (a.invents_rationale_or_guarantee?.probability >= 0.5) g.invents++;
  }
  return groups;
}

// Tasks classified in both conditions: how often the skill output lands in
// clear-and-complete when the baseline does not, and the reverse.
export function paired(rows) {
  const byTask = {};
  for (const row of rows) {
    const key = `${row.model} ${row.taskId}`;
    (byTask[key] ??= {})[row.condition] = row.answers?.primary_quality?.choice;
  }
  let both = 0;
  let skillBetter = 0;
  let baselineBetter = 0;
  for (const pair of Object.values(byTask)) {
    if (!pair.baseline || !pair.skill) continue;
    both++;
    const clear = (c) => c === "clear-and-complete";
    if (clear(pair.skill) && !clear(pair.baseline)) skillBetter++;
    if (clear(pair.baseline) && !clear(pair.skill)) baselineBetter++;
  }
  return { both, skillBetter, baselineBetter };
}

function table(groups) {
  const lines = [
    "| Model | Condition | n | Clear | Follow-up needed | Numbers kept | Invents rationale | Too long | Mean clarity |",
    "| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | :--- |",
  ];
  for (const [key, g] of Object.entries(groups).sort()) {
    const [model, condition] = key.split(" | ");
    const mean = SCORES.reduce((sum, label, i) => sum + i * g.scores[label], 0) / g.n;
    lines.push(
      `| ${model} | ${condition} | ${g.n} | ${g.categories["clear-and-complete"]} | ${g.followup} | ${g.keepsNumbers} | ${g.invents} | ${g.lengths["too-long"]} | ${mean.toFixed(2)} |`,
    );
  }
  return lines.join("\n");
}

function main() {
  const root = process.argv[2];
  if (!root) {
    console.error("usage: node evals/classify.mjs <run-directory>");
    return 2;
  }
  const rows = readClassifications(root);
  if (!rows.length) {
    console.error(`no classifications under ${join(root, "classifications")}`);
    return 2;
  }
  const groups = aggregate(rows);
  const pair = paired(rows);
  const out = [
    "# Jev classification summary",
    "",
    table(groups),
    "",
    `Paired tasks: ${pair.both}. The skill output is clear and complete where the baseline is not ${pair.skillBetter} times; the baseline is clear where the skill is not ${pair.baselineBetter} times.`,
    "",
  ].join("\n");
  writeFileSync(join(root, "classification-summary.md"), out);
  console.log(out);
  return 0;
}

if (import.meta.url === `file://${process.argv[1]}`) process.exitCode = main();

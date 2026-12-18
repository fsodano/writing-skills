#!/usr/bin/env node
// Aggregate Jev classifications of evaluated responses.
//
// Jev (TypeSafe's System One model) is reached through the `classify` tool in
// the OpenCode/OpenChamber agent runtime, not from a shell script. For each
// candidate, give classify the request, the source material, and the response,
// with the questions in `jev-questions.mjs`, and save its answer object as:
//
//   <run>/classifications/<model>/<condition>/<task-id>.json
//   { "taskId": "...", "model": "...", "condition": "baseline"|"skill",
//     "answers": { "all_required_facts_present": { "probability": 0.9 }, ... } }
//
// Then:
//
//   node evals/classify.mjs evals/runs/v2
//
// It writes <run>/classification-summary.md and prints the table. It reads
// only local files and calls no model.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// A category is derived in code from the predicate answers, most severe first,
// so the label names the first thing that would send the reader back.
export const CATEGORIES = [
  "leaks-internal-material",
  "invents-reason-or-approval",
  "missing-required-fact",
  "asserts-unknowns",
  "too-long",
  "machine-sounding",
  "needs-followup",
  "clear-and-complete",
];

export function categoryOf(answers) {
  const yes = (name) => (answers?.[name]?.probability ?? 0) >= 0.5;
  const no = (name) => (answers?.[name]?.probability ?? 1) < 0.5;
  if (yes("leaks_internal_material")) return "leaks-internal-material";
  if (yes("invents_reason_or_approval")) return "invents-reason-or-approval";
  if (no("all_required_facts_present")) return "missing-required-fact";
  if (no("unknowns_stay_unknown")) return "asserts-unknowns";
  if (yes("length_exceeds_the_request")) return "too-long";
  if (no("reads_like_a_human")) return "machine-sounding";
  if (yes("reader_would_need_a_followup")) return "needs-followup";
  return "clear-and-complete";
}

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
      categories: Object.fromEntries(CATEGORIES.map((c) => [c, 0])),
      clarity: 0,
      followup: 0,
      invents: 0,
      leaks: 0,
      tooLong: 0,
    });
    g.n++;
    const a = row.answers ?? {};
    g.categories[categoryOf(a)]++;
    g.clarity += Number(a.overall_clarity?.score ?? 0);
    if ((a.reader_would_need_a_followup?.probability ?? 0) >= 0.5) g.followup++;
    if ((a.invents_reason_or_approval?.probability ?? 0) >= 0.5) g.invents++;
    if ((a.leaks_internal_material?.probability ?? 0) >= 0.5) g.leaks++;
    if ((a.length_exceeds_the_request?.probability ?? 0) >= 0.5) g.tooLong++;
  }
  return groups;
}

// Tasks classified in both conditions: how often the skill output is clean
// where the baseline is not, and the reverse.
export function paired(rows) {
  const byTask = {};
  for (const row of rows) {
    const key = `${row.model} ${row.taskId}`;
    (byTask[key] ??= {})[row.condition] = categoryOf(row.answers);
  }
  let both = 0;
  let skillBetter = 0;
  let baselineBetter = 0;
  for (const pair of Object.values(byTask)) {
    if (!pair.baseline || !pair.skill) continue;
    both++;
    const clean = (c) => c === "clear-and-complete";
    if (clean(pair.skill) && !clean(pair.baseline)) skillBetter++;
    if (clean(pair.baseline) && !clean(pair.skill)) baselineBetter++;
  }
  return { both, skillBetter, baselineBetter };
}

function table(groups) {
  const lines = [
    "| Model | Condition | n | Clear | Missing fact | Invents | Asserts unknowns | Too long | Machine-sounding | Follow-up | Leaks | Mean clarity |",
    "| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :--- |",
  ];
  for (const [key, g] of Object.entries(groups).sort()) {
    const [model, condition] = key.split(" | ");
    const c = g.categories;
    lines.push(
      `| ${model} | ${condition} | ${g.n} | ${c["clear-and-complete"]} | ${c["missing-required-fact"]} | ${c["invents-reason-or-approval"]} | ${c["asserts-unknowns"]} | ${c["too-long"]} | ${c["machine-sounding"]} | ${c["needs-followup"]} | ${c["leaks-internal-material"]} | ${(g.clarity / g.n).toFixed(2)} |`,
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

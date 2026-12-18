import { test } from "node:test";
import assert from "node:assert/strict";
import { aggregate, paired } from "../../evals/classify.mjs";

const answers = (category, { followup = 0.1, numbers = 0.9, invents = 0.1, length = "about-right", score = 3 } = {}) => ({
  primary_quality: { choice: category },
  reader_would_need_a_followup: { probability: followup },
  keeps_source_numbers: { probability: numbers },
  invents_rationale_or_guarantee: { probability: invents },
  length_verdict: { choice: length },
  overall_clarity: { score },
});

test("aggregate counts categories, flags, and clarity per model and condition", () => {
  const rows = [
    { model: "m", condition: "baseline", taskId: "t1", answers: answers("too-long", { followup: 0.9, length: "too-long", score: 2 }) },
    { model: "m", condition: "baseline", taskId: "t2", answers: answers("machine-sounding", { invents: 0.8 }) },
    { model: "m", condition: "skill", taskId: "t1", answers: answers("clear-and-complete", { score: 4 }) },
    { model: "m", condition: "skill", taskId: "t2", answers: answers("missing-required-fact", { numbers: 0.2 }) },
  ];
  const groups = aggregate(rows);
  const base = groups["m | baseline"];
  assert.equal(base.n, 2);
  assert.equal(base.categories["too-long"], 1);
  assert.equal(base.categories["machine-sounding"], 1);
  assert.equal(base.followup, 1);
  assert.equal(base.invents, 1);
  assert.equal(base.lengths["too-long"], 1);
  assert.deepEqual(base.scores, { poor: 0, weak: 0, ok: 1, good: 1, excellent: 0 });
  const skill = groups["m | skill"];
  assert.equal(skill.categories["clear-and-complete"], 1);
  assert.equal(skill.keepsNumbers, 1);
});

test("paired compares the two conditions on the same task", () => {
  const rows = [
    { model: "m", condition: "baseline", taskId: "t1", answers: answers("too-long") },
    { model: "m", condition: "skill", taskId: "t1", answers: answers("clear-and-complete") },
    { model: "m", condition: "baseline", taskId: "t2", answers: answers("clear-and-complete") },
    { model: "m", condition: "skill", taskId: "t2", answers: answers("poor-structure") },
    { model: "m", condition: "skill", taskId: "t3", answers: answers("clear-and-complete") },
  ];
  const pair = paired(rows);
  assert.deepEqual(pair, { both: 2, skillBetter: 1, baselineBetter: 1 });
});

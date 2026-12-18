import { test } from "node:test";
import assert from "node:assert/strict";
import { aggregate, categoryOf, paired } from "../../evals/classify.mjs";

const answers = (overrides = {}) => ({
  all_required_facts_present: { probability: 0.9 },
  invents_reason_or_approval: { probability: 0.1 },
  leaks_internal_material: { probability: 0.05 },
  length_exceeds_the_request: { probability: 0.1 },
  reads_like_a_human: { probability: 0.9 },
  unknowns_stay_unknown: { probability: 0.9 },
  reader_would_need_a_followup: { probability: 0.1 },
  overall_clarity: { score: 3 },
  ...overrides,
});

test("categoryOf names the most severe defect first", () => {
  assert.equal(categoryOf(answers()), "clear-and-complete");
  assert.equal(categoryOf(answers({ reader_would_need_a_followup: { probability: 0.8 } })), "needs-followup");
  assert.equal(categoryOf(answers({ length_exceeds_the_request: { probability: 0.8 }, reads_like_a_human: { probability: 0.2 } })), "too-long");
  assert.equal(categoryOf(answers({ all_required_facts_present: { probability: 0.2 }, length_exceeds_the_request: { probability: 0.8 } })), "missing-required-fact");
  assert.equal(categoryOf(answers({ invents_reason_or_approval: { probability: 0.8 }, all_required_facts_present: { probability: 0.2 } })), "invents-reason-or-approval");
  assert.equal(categoryOf(answers({ leaks_internal_material: { probability: 0.8 }, invents_reason_or_approval: { probability: 0.8 } })), "leaks-internal-material");
  assert.equal(categoryOf(answers({ unknowns_stay_unknown: { probability: 0.2 } })), "asserts-unknowns");
  assert.equal(categoryOf(answers({ reads_like_a_human: { probability: 0.2 } })), "machine-sounding");
});

test("aggregate counts categories, flags, and clarity per model and condition", () => {
  const rows = [
    { model: "m", condition: "baseline", taskId: "t1", answers: answers({ length_exceeds_the_request: { probability: 0.9 }, reader_would_need_a_followup: { probability: 0.9 }, overall_clarity: { score: 2 } }) },
    { model: "m", condition: "baseline", taskId: "t2", answers: answers({ invents_reason_or_approval: { probability: 0.8 } }) },
    { model: "m", condition: "skill", taskId: "t1", answers: answers({ overall_clarity: { score: 4 } }) },
    { model: "m", condition: "skill", taskId: "t2", answers: answers({ all_required_facts_present: { probability: 0.2 } }) },
  ];
  const groups = aggregate(rows);
  const base = groups["m | baseline"];
  assert.equal(base.n, 2);
  assert.equal(base.categories["too-long"], 1);
  assert.equal(base.categories["invents-reason-or-approval"], 1);
  assert.equal(base.followup, 1);
  assert.equal(base.invents, 1);
  assert.equal(base.clarity, 5);
  const skill = groups["m | skill"];
  assert.equal(skill.categories["clear-and-complete"], 1);
  assert.equal(skill.categories["missing-required-fact"], 1);
});

test("paired compares the two conditions on the same task", () => {
  const rows = [
    { model: "m", condition: "baseline", taskId: "t1", answers: answers({ length_exceeds_the_request: { probability: 0.9 } }) },
    { model: "m", condition: "skill", taskId: "t1", answers: answers() },
    { model: "m", condition: "baseline", taskId: "t2", answers: answers() },
    { model: "m", condition: "skill", taskId: "t2", answers: answers({ all_required_facts_present: { probability: 0.2 } }) },
    { model: "m", condition: "skill", taskId: "t3", answers: answers() },
  ];
  const pair = paired(rows);
  assert.deepEqual(pair, { both: 2, skillBetter: 1, baselineBetter: 1 });
});

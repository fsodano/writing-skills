import { test } from "node:test";
import assert from "node:assert/strict";
import { tasks } from "../../evals/dataset.mjs";
import { buildPrompt, scoreOutput, summarySection, wordCount } from "../../evals/lib.mjs";
import { judgePrompt, parseJudgment } from "../../evals/judge.mjs";

test("dataset has 48 unique tasks across 12 categories", () => {
  assert.equal(tasks.length, 48);
  const ids = new Set(tasks.map((t) => t.id));
  assert.equal(ids.size, tasks.length);
  const cats = new Set(tasks.map((t) => t.category));
  assert.equal(cats.size, 12);
  for (const cat of cats) {
    assert.equal(tasks.filter((t) => t.category === cat).length, 4, cat);
  }
});

test("every task has source, instruction, and compilable checks", () => {
  for (const task of tasks) {
    assert.ok(task.source.length > 20, `${task.id}: source too short`);
    assert.ok(task.instruction.length > 20, `${task.id}: instruction too short`);
    assert.ok(
      task.checks.mustInclude.length + task.checks.mustIncludeText.length > 0,
      `${task.id}: no required content checks`,
    );
    for (const spec of [
      ...task.checks.mustInclude,
      ...task.checks.mustNot,
      ...task.checks.summaryMustNot,
    ]) {
      assert.doesNotThrow(() => new RegExp(spec.pattern, spec.flags ?? "i"), `${task.id}: ${spec.name}`);
    }
  }
});

test("skill prompt includes the skill and source; baseline includes no skill", () => {
  const task = tasks[0];
  const base = buildPrompt(task, "");
  const skill = buildPrompt(task, "# Skill body");
  assert.ok(base.includes(task.source));
  assert.ok(base.includes(task.instruction));
  assert.ok(!base.includes("<writing_skill>"));
  assert.ok(skill.includes("<writing_skill>"));
  assert.ok(skill.includes("# Skill body"));
});

test("scorer reports missing facts, forbidden claims, and word limits", () => {
  const task = {
    checks: {
      mustInclude: [{ name: "number", pattern: "\\b42\\b", flags: "i" }],
      mustIncludeText: ["exact phrase"],
      mustNot: [{ name: "invented", pattern: "because it is faster", flags: "i" }],
      summaryMustNot: [],
      wordLimit: 20,
    },
  };
  const ok = scoreOutput(task, "The answer is 42 with exact phrase. Done.");
  assert.deepEqual(ok.failures, []);
  const bad = scoreOutput(task, "It is faster because it is faster and missing details ".repeat(4));
  assert.ok(bad.failures.some((f) => f.startsWith("missing literal")));
  assert.ok(bad.failures.some((f) => f.startsWith("missing: number")));
  assert.ok(bad.failures.some((f) => f.startsWith("forbidden: invented")));
  assert.ok(bad.failures.some((f) => f.startsWith("over word limit")));
});

test("scorer flags a banned phrase through the repository checker", () => {
  const task = { checks: { mustInclude: [], mustIncludeText: [], mustNot: [], summaryMustNot: [] } };
  const res = scoreOutput(task, "We will seamlessly leverage the cache.");
  assert.ok(res.warnings.some((w) => w.includes("banned-word")));
  assert.ok(res.bannedFindings >= 2);
});

test("summarySection extracts the summary heading and stops at the next section", () => {
  const doc = "# Title\n\n## Summary\n\nPlain text.\n\n## Details\n\n`code`";
  assert.equal(summarySection(doc), "Plain text.");
});

test("wordCount handles whitespace and empty text", () => {
  assert.equal(wordCount(""), 0);
  assert.equal(wordCount("a  b\nc"), 3);
});

test("judge prompt carries both candidates and the task focus", () => {
  const task = tasks[0];
  const prompt = judgePrompt(task, "BASE TEXT", "SKILL TEXT");
  assert.ok(prompt.includes("BASE TEXT"));
  assert.ok(prompt.includes("SKILL TEXT"));
  assert.ok(prompt.includes(task.source));
  assert.ok(prompt.includes(task.judgeFocus));
});

test("judge JSON parser accepts a fenced object and rejects missing scores", () => {
  const scores = { clarity: 4, structure: 4, evidence: 5, voice: 4, concision: 3, format: 4, overall: 4 };
  const raw = JSON.stringify({ A: scores, B: scores, winner: "tie", defects: { A: [], B: [] }, reason: "same" });
  const parsed = parseJudgment("```json\n" + raw + "\n```");
  assert.equal(parsed.winner, "tie");
  assert.equal(parsed.A.overall, 4);
  assert.throws(() => parseJudgment('{"A":{},"B":{},"winner":"A"}'));
  assert.throws(() => parseJudgment("not json"));
});

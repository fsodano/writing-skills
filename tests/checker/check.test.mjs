import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dirname, "..", "..");
const checker = join(root, "skills", "writing", "scripts", "check-doc.py");

function check(text) {
  const dir = mkdtempSync(join(tmpdir(), "checker-"));
  try {
    const file = join(dir, "doc.md");
    writeFileSync(file, text, "utf8");
    try {
      const stdout = execFileSync("python3", [checker, file, "--no-render"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });
      return { ok: true, kinds: [], output: stdout };
    } catch (error) {
      const output = String(error.stdout ?? "");
      const kinds = [];
      for (const line of output.split("\n")) {
        const m = /^\S+:\d+: \[([^\]]+)\] /.exec(line);
        if (m) kinds.push(m[1]);
      }
      return { ok: false, kinds, output };
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("extended machine-writing phrases are reported as banned", () => {
  for (const text of [
    "It's worth noting that the worker retries twice.",
    "In summary, the queue drains at night.",
    "As we saw earlier, the cache is empty.",
    "Let's dive into the config.",
    "In today's fast-paced landscape, deploys are risky.",
    "The change is a game-changer for billing.",
    "Not only is it fast but also durable.",
    "You can utilize the new flag.",
    "That is a testament to the team.",
  ]) {
    const res = check(text);
    assert.ok(res.kinds.includes("banned-word"), `${text}: ${res.output}`);
  }
});

test("extended significance tags catch participles and non-restrictive which clauses", () => {
  for (const text of [
    "The cache stores sessions for 8 hours, making eviction mandatory.",
    "The worker retries the job, preventing duplicate writes.",
    "The deploy adds an index — ensuring faster lookups.",
    "The flag defaults to false, which allows a staged rollout.",
  ]) {
    const res = check(text);
    assert.ok(res.kinds.includes("significance-tag"), `${text}: ${res.output}`);
  }
});

test("plain concrete consequences and code blocks are not flagged", () => {
  const text = [
    "The worker retries the job, then marks it failed.",
    "The cache stores sessions for 8 hours. Eviction runs hourly.",
    "The flag defaults to false. Operators can enable it per account.",
    "",
    "```text",
    "In summary, it's worth noting, seamlessly — ensuring speed.",
    "```",
    "",
    "Inline `seamlessly in summary` is code.",
  ].join("\n");
  const res = check(text);
  assert.equal(res.ok, true, res.output);
});

test("discouraged words stay warnings with a reason", () => {
  const res = check("This pivotal step is automatically retried.");
  assert.ok(res.kinds.includes("discouraged-word"), res.output);
  assert.ok(!res.kinds.includes("banned-word"), res.output);
});

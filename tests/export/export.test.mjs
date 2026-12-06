import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..", "..");
const script = join(root, "scripts", "export-claude-agents.mjs");
const outDir = join(root, "dist", "claude-code", "agents");

test("the Claude Code copies exist", () => {
  for (const name of ["writer", "explainer"]) {
    assert.ok(existsSync(join(outDir, `${name}.md`)), `missing ${name}.md`);
  }
});

test("the Claude Code copies match the agent prompts", () => {
  const result = execFileSync(process.execPath, [script, "--check"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  assert.equal(result, "");
});

test("a copy carries frontmatter and no OpenCode permissions", () => {
  const text = readFileSync(join(outDir, "explainer.md"), "utf8");
  assert.match(text, /^---\nname: explainer\ndescription: ".+"\ntools: /);
  assert.match(text, /model: inherit/);
  assert.ok(!text.includes("permissions:"), "OpenCode permission block leaked");
});

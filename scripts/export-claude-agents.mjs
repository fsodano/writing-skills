#!/usr/bin/env node
// Generate Claude Code subagent copies of the OpenCode agents.
//
//   node scripts/export-claude-agents.mjs          write dist/claude-code/agents/
//   node scripts/export-claude-agents.mjs --check  fail when the copies are stale
//
// Claude Code has no permission blocks, so a copy carries the prompt and a
// tools list. The `.md`-only and read-only limits stay prompt-level there; the
// tools list cannot enforce them.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const outDir = join(root, "dist", "claude-code", "agents");

const AGENTS = {
  writer: "Read, Write, Edit, Grep, Glob, Bash, WebFetch",
  explainer: "Read, Grep, Glob, Bash, WebFetch",
};

const NOTICE =
  "<!-- Generated from agents/{name}.md by scripts/export-claude-agents.mjs. Do not edit. -->";

function parse(name) {
  const source = join(root, "agents", `${name}.md`);
  const text = readFileSync(source, "utf8");
  const match = /^---\n([\s\S]*?)\n---\n\n?([\s\S]*)$/.exec(text);
  if (!match) throw new Error(`${source}: missing YAML frontmatter`);
  const description = /^description:\s*(.+)$/m.exec(match[1])?.[1]?.trim();
  if (!description) throw new Error(`${source}: missing description`);
  return { description, body: match[2] };
}

export function render(name) {
  const { description, body } = parse(name);
  const notice = NOTICE.replace("{name}", name);
  return [
    "---",
    `name: ${name}`,
    `description: ${JSON.stringify(description)}`,
    `tools: ${AGENTS[name]}`,
    "model: inherit",
    "---",
    "",
    notice,
    "",
    body,
  ].join("\n");
}

export function files() {
  return Object.fromEntries(
    Object.keys(AGENTS).map((name) => [join(outDir, `${name}.md`), render(name)]),
  );
}

const check = process.argv.includes("--check");
let stale = [];
for (const [path, content] of Object.entries(files())) {
  if (check) {
    let existing = "";
    try {
      existing = readFileSync(path, "utf8");
    } catch {
      // A missing file counts as stale.
    }
    if (existing !== content) stale.push(path);
  } else {
    mkdirSync(outDir, { recursive: true });
    writeFileSync(path, content);
  }
}

if (check && stale.length) {
  console.error(`stale Claude Code copies:\n  ${stale.join("\n  ")}`);
  console.error("run node scripts/export-claude-agents.mjs");
  process.exitCode = 1;
} else if (!check) {
  console.log(`wrote ${Object.keys(files()).length} files to ${outDir}`);
}

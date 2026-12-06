import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..", "..");

function frontmatter(name) {
  const text = readFileSync(join(root, "agents", `${name}.md`), "utf8");
  const match = /^---\n([\s\S]*?)\n---/.exec(text);
  assert.ok(match, `${name}: missing YAML frontmatter`);
  return match[1];
}

function rules(name) {
  const entries = [];
  let current = null;
  for (const line of frontmatter(name).split("\n")) {
    const action = /^\s+- action:\s*(\S+)/.exec(line);
    if (action) {
      current = { action: action[1] };
      entries.push(current);
      continue;
    }
    const field = /^\s+(resource|effect):\s*(.+)$/.exec(line);
    if (field && current) {
      current[field[1]] = field[2].trim().replace(/^"(.*)"$/, "$1");
    }
  }
  return entries;
}

test("every permission rule names an action, a resource, and an effect", () => {
  for (const name of ["writer", "explainer"]) {
    for (const rule of rules(name)) {
      assert.ok(rule.action && rule.resource && rule.effect, `${name}: incomplete rule ${JSON.stringify(rule)}`);
      assert.ok(["allow", "deny", "ask"].includes(rule.effect), `${name}: bad effect ${rule.effect}`);
    }
  }
});

test("the explainer holds no edit permission", () => {
  const edits = rules("explainer").filter((rule) => rule.action === "edit" && rule.effect === "allow");
  assert.deepEqual(edits, [], "a read-only agent must not allow edits");
});

test("the writer edits only documentation extensions", () => {
  const allowed = rules("writer")
    .filter((rule) => rule.action === "edit" && rule.effect === "allow")
    .map((rule) => rule.resource)
    .sort();
  assert.deepEqual(allowed, ["*.md", "*.mdx", "*.txt"]);
});

test("neither agent allows an unrestricted shell", () => {
  for (const name of ["writer", "explainer"]) {
    const wide = rules(name).filter(
      (rule) => rule.action === "shell" && rule.effect === "allow" && rule.resource === "*",
    );
    assert.deepEqual(wide, [], `${name}: shell "*" allow defeats the read-only posture`);
  }
});

test("both agents may run the document checker", () => {
  for (const name of ["writer", "explainer"]) {
    const allowed = rules(name).filter(
      (rule) =>
        rule.action === "shell" &&
        rule.effect === "allow" &&
        rule.resource.includes("check-doc.py"),
    );
    assert.equal(allowed.length, 1, `${name}: needs exactly one checker rule`);
  }
});

test("the agents inherit the session model", () => {
  for (const name of ["writer", "explainer"]) {
    assert.ok(!/^model:/m.test(frontmatter(name)), `${name}: pinning a model here defeats the README promise`);
  }
});

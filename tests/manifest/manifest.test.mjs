import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..", "..");
const skillsDir = join(root, "skills");
const index = JSON.parse(readFileSync(join(skillsDir, "index.json"), "utf8"));

const dirs = readdirSync(skillsDir)
  .filter((name) => statSync(join(skillsDir, name)).isDirectory())
  .sort();

test("the catalog lists exactly the skill directories on disk", () => {
  const listed = index.skills.map((entry) => entry.name).sort();
  assert.deepEqual(listed, dirs);
});

test("every catalog entry points at files that exist", () => {
  for (const entry of index.skills) {
    assert.ok(entry.files.includes("SKILL.md"), `${entry.name}: SKILL.md is not listed`);
    for (const file of entry.files) {
      assert.ok(
        existsSync(join(skillsDir, entry.name, file)),
        `${entry.name}: missing ${file}`,
      );
    }
  }
});

test("every skill entry carries a numeric version", () => {
  for (const entry of index.skills) {
    assert.match(String(entry.version), /^\d+$/, `${entry.name}: version is not numeric`);
  }
});

test("every SKILL.md declares a matching name and a description", () => {
  for (const dir of dirs) {
    const text = readFileSync(join(skillsDir, dir, "SKILL.md"), "utf8");
    const front = /^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? "";
    const name = /^name:\s*(.+)$/m.exec(front)?.[1]?.trim();
    const description = /^description:\s*(.+)$/m.exec(front)?.[1]?.trim();
    assert.equal(name, dir, `${dir}: frontmatter name should equal the directory`);
    assert.ok(description && description.length > 20, `${dir}: description is missing or too short`);
  }
});

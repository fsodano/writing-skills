import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { mechanical, manualDefects } from "./fixture.mjs";

const dir = import.meta.dirname;
const checker = join(dir, "..", "..", "skills", "writing", "scripts", "check-doc.py");

function checkDoc(file) {
  try {
    const stdout = execFileSync("python3", [checker, file, "--no-render"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { ok: true, kinds: new Set(), output: stdout };
  } catch (error) {
    const kinds = new Set(
      String(error.stdout ?? "")
        .split("\n")
        .map((line) => /^\S+:\d+: \[([^\]]+)\]/.exec(line)?.[1])
        .filter(Boolean),
    );
    return { ok: false, kinds, output: String(error.stdout ?? "") };
  }
}

test("the good ADR passes the mechanical checker", () => {
  const result = checkDoc(join(dir, "good-adr.md"));
  assert.equal(result.ok, true, result.output);
});

test("the bad ADR triggers every listed mechanical check", () => {
  const result = checkDoc(join(dir, "bad-adr.md"));
  assert.equal(result.ok, false, "bad-adr.md should not pass");
  const missed = mechanical.filter((kind) => !result.kinds.has(kind));
  assert.deepEqual(missed, [], `missing checks: ${missed.join(", ")}`);
});

test("the bad ADR triggers nothing outside the fixture", () => {
  const result = checkDoc(join(dir, "bad-adr.md"));
  const extra = [...result.kinds].filter((kind) => !mechanical.includes(kind));
  assert.deepEqual(extra, [], `unlisted checks: ${extra.join(", ")}`);
});

test("the calibration CLI exits 0 on the worked pair", () => {
  const out = execFileSync(process.execPath, [join(dir, "check.mjs"), "--calibrate"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  assert.match(out, /PASS good-adr\.md is clean/);
  assert.match(out, /PASS bad-adr\.md triggered all/);
});

test("the code-truth defect has a fixture to contradict", () => {
  const code = readFileSync(join(dir, "session-store.mjs"), "utf8");
  assert.match(code, /SESSION_TTL_SECONDS = 60 \* 60 \* 8/);
  assert.match(code, /return false/);
});

test("every manual defect quote still exists in bad-adr.md", () => {
  const text = readFileSync(join(dir, "bad-adr.md"), "utf8");
  const missing = manualDefects
    .filter((defect) => defect.id !== "wide-diagram")
    .filter((defect) => !text.includes(defect.quote))
    .map((defect) => defect.id);
  assert.deepEqual(missing, [], `quotes drifted: ${missing.join(", ")}`);
});

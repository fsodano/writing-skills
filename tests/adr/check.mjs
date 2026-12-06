// Calibration for the writer -> explainer loop. Runs the mechanical checker on
// the worked ADR pair and reports what it caught.
//
//   node tests/adr/check.mjs --calibrate   check the pair against the fixture
//   node tests/adr/check.mjs --defects     list the defects no regex settles
//   node tests/adr/check.mjs <file.md>     check any candidate document
//
// Exit codes: 0 clean, 1 findings or calibration failure, 2 usage or read error.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { mechanical, manualDefects } from "./fixture.mjs";

const dir = import.meta.dirname;
const checker = join(dir, "..", "..", "skills", "writing", "scripts", "check-doc.py");

function run(file) {
  try {
    const stdout = execFileSync("python3", [checker, file, "--no-render"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { status: 0, lines: [], counts: {} };
  } catch (error) {
    if (error.code === "ENOENT") return { status: 2, lines: [], counts: {} };
    const lines = String(error.stdout ?? "")
      .split("\n")
      .filter((line) => /^\S+:\d+: \[/.test(line));
    const counts = {};
    for (const line of lines) {
      const kind = /\[([^\]]+)\]/.exec(line)?.[1];
      counts[kind] = (counts[kind] ?? 0) + 1;
    }
    return { status: error.status ?? 1, lines, counts };
  }
}

function failed(message) {
  failures += 1;
  console.log(`FAIL ${message}`);
}

let failures = 0;

function calibrate() {
  const good = run(join(dir, "good-adr.md"));
  const bad = run(join(dir, "bad-adr.md"));

  if (good.status !== 0) {
    failed(`good-adr.md should be clean, got ${good.lines.length} finding(s):`);
    for (const line of good.lines) console.log(`  ${line}`);
  } else {
    console.log("PASS good-adr.md is clean");
  }

  const missed = mechanical.filter((kind) => !bad.counts[kind]);
  const extra = Object.keys(bad.counts).filter((kind) => !mechanical.includes(kind));
  if (missed.length) failed(`bad-adr.md did not trigger: ${missed.join(", ")}`);
  if (extra.length) failed(`bad-adr.md triggered unlisted checks: ${extra.join(", ")}`);
  if (!missed.length && !extra.length) {
    console.log(`PASS bad-adr.md triggered all ${mechanical.length} listed checks`);
  }

  const text = readFileSync(join(dir, "bad-adr.md"), "utf8");
  for (const defect of manualDefects) {
    if (defect.id === "wide-diagram") continue;
    if (!text.includes(defect.quote)) failed(`bad-adr.md lost the ${defect.id} quote`);
  }
  console.log(`PASS ${manualDefects.length} manual defects are listed for review`);
  return failures ? 1 : 0;
}

function main(arg) {
  if (arg === "--calibrate" || arg === undefined) {
    return calibrate();
  }
  if (arg === "--defects") {
    for (const defect of manualDefects) {
      console.log(`${defect.id}: "${defect.quote}"\n  ${defect.rule}`);
    }
    return 0;
  }
  if (arg === "--help" || arg === "-h") {
    console.log("node tests/adr/check.mjs [--calibrate|--defects|<file.md>]");
    return 0;
  }
  let result;
  try {
    readFileSync(arg);
  } catch {
    console.error(`cannot read ${arg}`);
    return 2;
  }
  result = run(arg);
  for (const line of result.lines) console.log(line);
  return result.status;
}

process.exitCode = main(process.argv[2]);

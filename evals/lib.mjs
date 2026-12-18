// Shared helpers for the model evaluation harness. No dependencies.
import { execFileSync, spawn } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const root = join(dirname(fileURLToPath(import.meta.url)), "..");
export const skillPath = join(root, "skills", "writing", "SKILL.md");
export const checkerPath = join(root, "skills", "writing", "scripts", "check-doc.py");

export function loadSkill() {
  return readFileSync(skillPath, "utf8");
}

// Build a clean OpenCode home: no global AGENTS.md, no installed skills, no
// project config. The provider credential is copied from the user's real
// OpenCode database so model calls work without inheriting writing skills.
//
// The schema is initialized once and the resulting database is copied into
// every later home: repeating the CLI init and the attach to a multi-GB
// database for each home is slow and can wait on the database's locks.
let templateDb = null;

export function prepareHome() {
  const home = mkdtempSync(join(tmpdir(), "writing-eval-home-"));
  const data = join(home, ".local", "share", "opencode");
  mkdirSync(data, { recursive: true });
  mkdirSync(join(home, ".config"), { recursive: true });

  const realData = join(process.env.HOME ?? "", ".local", "share", "opencode");
  const auth = join(realData, "auth.json");
  if (existsSync(auth)) copyFileSync(auth, join(data, "auth.json"));

  const db = join(data, "opencode.db");
  if (templateDb) {
    copyFileSync(templateDb, db);
    return home;
  }

  // Initialize the schema with a throwaway invocation, then copy credentials.
  const childEnv = cleanEnv(home);
  try {
    execFileSync(
      "opencode",
      ["run", "--standalone", "-m", "none/none", "--format", "json", "init"],
      { env: childEnv, stdio: "ignore", timeout: 20_000 },
    );
  } catch {
    // Expected: the throwaway model does not exist, but the DB is created.
  }
  const realDb = join(realData, "opencode.db");
  if (existsSync(realDb) && existsSync(db)) {
    try {
      execFileSync("sqlite3", [
        db,
        `attach '${realDb.replaceAll("'", "''")}' as orig; ` +
          "insert or ignore into credential select * from orig.credential; detach orig;",
      ], { stdio: "ignore", timeout: 60_000 });
    } catch {
      // Credentials may live elsewhere; the run reports model errors plainly.
    }
  }
  templateDb = db;
  return home;
}

export function cleanEnv(home) {
  const env = { ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, ".config") };
  delete env.OPENCODE_CONFIG;
  delete env.OPENCODE_CONFIG_CONTENT;
  delete env.OPENCODE_SESSION_ID;
  delete env.OPENCODE;
  delete env.OPENCHAMBER_SESSION_ID;
  return env;
}

export function cleanupHome(home) {
  rmSync(home, { recursive: true, force: true });
}

export function buildPrompt(task, skill) {
  const artifactOnly =
    "Do not use tools. Output only the requested artifact, with no preamble, " +
    "no commentary about these instructions, and no surrounding code fence " +
    "unless the artifact itself is code.";
  const body =
    `Source material:\n\n${task.source}\n\n` +
    `Request:\n${task.instruction}\n\n` +
    `${artifactOnly}`;
  if (!skill) return body;
  return (
    "You are writing for human readers. Apply the following writing skill to " +
    "every word of your response.\n\n" +
    `<writing_skill>\n${skill}\n</writing_skill>\n\n---\n\n` +
    body
  );
}

function parseStream(stdout) {
  const texts = [];
  let error = null;
  let tokens = null;
  let cost = null;
  let lastSession = null;
  for (const line of stdout.split("\n")) {
    if (!line.trim()) continue;
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    if (event.sessionID) lastSession = event.sessionID;
    if (event.type === "text" && event.part?.text) texts.push(event.part.text);
    if (event.type === "error") {
      error = event.error?.message ?? JSON.stringify(event.error ?? event);
    }
    if (event.type === "step_finish" && event.part?.tokens) {
      tokens = event.part.tokens;
      if (typeof event.part.cost === "number") cost = (cost ?? 0) + event.part.cost;
    }
  }
  return { text: texts.join("").trim(), error, tokens, cost, sessionID: lastSession };
}

export async function callModel({ model, prompt, home, timeoutMs = 180_000, retries = 1 }) {
  let lastError = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const started = Date.now();
    try {
      const result = await new Promise((resolve) => {
        // detached gives the call its own process group, so a timeout kills the
        // private server the CLI spawns too, not just the CLI itself.
        const child = spawn(
          "opencode",
          ["run", "--standalone", "--format", "json", "--title", "writing-eval", "-m", model, prompt],
          { env: cleanEnv(home), stdio: ["ignore", "pipe", "pipe"], detached: true },
        );
        let stdout = "";
        let stderr = "";
        let timedOut = false;
        const timer = setTimeout(() => {
          timedOut = true;
          try {
            process.kill(-child.pid, "SIGKILL");
          } catch {
            child.kill("SIGKILL");
          }
        }, timeoutMs);
        child.stdout.on("data", (d) => (stdout += d));
        child.stderr.on("data", (d) => (stderr += d));
        child.on("close", (code) => {
          clearTimeout(timer);
          resolve({ code, stdout, stderr, timedOut, durationMs: Date.now() - started });
        });
      });
      const parsed = parseStream(result.stdout);
      if (result.timedOut) throw new Error(`timeout after ${timeoutMs}ms`);
      if (parsed.error) throw new Error(parsed.error);
      if (result.code !== 0) throw new Error(`exit ${result.code}: ${result.stderr.slice(0, 300)}`);
      if (!parsed.text) throw new Error(`empty text output: ${result.stderr.slice(0, 300)}`);
      return { ...parsed, durationMs: result.durationMs, attempts: attempt + 1 };
    } catch (error) {
      lastError = error;
      if (attempt < retries) await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
    }
  }
  return { text: "", error: String(lastError?.message ?? lastError), attempts: retries + 1 };
}

export function wordCount(text) {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

// Text of the first summary-like section, or the opening block if none.
export function summarySection(text) {
  const lines = text.split("\n");
  let start = -1;
  let level = 0;
  for (let i = 0; i < lines.length; i++) {
    const m = /^(#{1,4})\s+(.*)$/.exec(lines[i]);
    if (m && /summary|bottom line/i.test(m[2])) {
      start = i + 1;
      level = m[1].length;
      break;
    }
  }
  if (start < 0) return text.slice(0, 900);
  const out = [];
  for (let i = start; i < lines.length; i++) {
    const m = /^(#{1,4})\s+/.exec(lines[i]);
    if (m && m[1].length <= level) break;
    out.push(lines[i]);
  }
  return out.join("\n").trim() || text.slice(0, 900);
}

export function testRegex(text, spec) {
  return new RegExp(spec.pattern, spec.flags ?? "i").test(text);
}

export function countMatches(text, spec) {
  const re = new RegExp(spec.pattern, `${(spec.flags ?? "i").replace("g", "")}g`);
  return (text.match(re) ?? []).length;
}

export function runChecker(text, home) {
  const dir = mkdtempSync(join(tmpdir(), "writing-eval-doc-"));
  try {
    const file = join(dir, "candidate.md");
    writeFileSync(file, text, "utf8");
    try {
      const stdout = execFileSync("python3", [checkerPath, file, "--no-render"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
        env: { ...process.env, HOME: home ?? process.env.HOME },
      });
      return { ok: true, findings: [] , output: stdout };
    } catch (error) {
      const output = String(error.stdout ?? "");
      const findings = [];
      for (const line of output.split("\n")) {
        const m = /^\S+:(\d+): \[([^\]]+)\] (.*)$/.exec(line);
        if (m) findings.push({ line: Number(m[1]), kind: m[2], message: m[3] });
      }
      return { ok: findings.length === 0, findings, output };
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// Deterministic score for one output. Returns failures separated into hard task
// failures (required facts/constraints) and checker findings (hints to review).
export function scoreOutput(task, text, home) {
  const failures = [];
  const warnings = [];
  for (const literal of task.checks.mustIncludeText ?? []) {
    if (!text.includes(literal)) failures.push(`missing literal: ${literal}`);
  }
  for (const spec of task.checks.mustInclude ?? []) {
    if (!testRegex(text, spec)) failures.push(`missing: ${spec.name}`);
  }
  for (const spec of task.checks.mustNot ?? []) {
    if (testRegex(text, spec)) failures.push(`forbidden: ${spec.name}`);
  }
  if (task.checks.summaryMustNot?.length) {
    const summary = summarySection(text);
    for (const spec of task.checks.summaryMustNot) {
      if (testRegex(summary, spec)) failures.push(`summary: ${spec.name}`);
    }
  }
  const words = wordCount(text);
  if (task.checks.wordLimit && words > task.checks.wordLimit) {
    failures.push(`over word limit: ${words} > ${task.checks.wordLimit}`);
  }
  const doc = runChecker(text, home);
  for (const f of doc.findings) {
    if (f.kind === "discouraged-word") warnings.push(`checker: ${f.message}`);
    else warnings.push(`checker[${f.kind}]: ${f.message}`);
  }
  const banned = doc.findings.filter((f) => f.kind !== "discouraged-word").length;
  return {
    failures,
    warnings,
    words,
    docFindings: doc.findings.length,
    bannedFindings: banned,
    floorPass: failures.length === 0,
  };
}

export function stripOuterFence(text) {
  const m = /^\s*```(?:markdown|md|text)?\n([\s\S]*?)\n```\s*$/.exec(text);
  return m ? m[1].trim() : text;
}

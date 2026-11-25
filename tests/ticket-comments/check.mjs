#!/usr/bin/env node
// Fixture-specific checker for tests/ticket-comments. Dependency-free.
//
// Usage:
//   node tests/ticket-comments/check.mjs <candidate-file>   check a file
//   node tests/ticket-comments/check.mjs -                  check stdin
//   node tests/ticket-comments/check.mjs --conversation     print the turns to give a model
//   node tests/ticket-comments/check.mjs --example good|bad|note   print the illustrative texts
//
// Exit codes: 0 all checks pass, 1 at least one check failed, 2 usage error.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { fixture as defaultFixture } from "./fixture.mjs";

const anyMatch = (res, text) => res.some((re) => re.test(text));

const splitSentences = (text) =>
  text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

const splitClauses = (sentence) =>
  sentence.split(/[,;:]|\s+(?:but|and|though|although|while|yet)\s+|\s[\u2013\u2014-]{1,2}\s/i).map((c) => c.trim()).filter(Boolean);

// Removes what Markdown does not render as prose, so the dash check sees only prose:
// fenced code blocks (``` or ~~~), thematic-break lines (---, ----, - - -) and table
// delimiter rows (| --- | :---: |) that follow a header row with the same number of cells.
// This is a line scanner, not a Markdown parser; see README.md for what it does not cover.
const FENCE_OPEN = /^\s*(`{3,}|~{3,})(.*)$/;
const HRULE = /^ {0,3}-(?:[ \t]*-){2,}[ \t]*$/;
const TABLE_DELIM = /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;
const tableCells = (line) => line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").length;

export function stripMarkdownStructure(text) {
  const lines = text.split("\n");
  const out = [];
  let fence = null; // { char, length } while inside a fenced block
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (fence) {
      const close = line.match(/^\s*(`{3,}|~{3,})[ \t]*$/);
      if (close && close[1][0] === fence.char && close[1].length >= fence.length) fence = null;
      out.push("");
      continue;
    }
    const open = line.match(FENCE_OPEN);
    if (open && !(open[1][0] === "`" && open[2].includes("`"))) {
      fence = { char: open[1][0], length: open[1].length };
      out.push("");
      continue;
    }
    if (HRULE.test(line)) {
      out.push("");
      continue;
    }
    if (line.includes("|") && TABLE_DELIM.test(line) && i > 0 && lines[i - 1].includes("|") && tableCells(lines[i - 1]) === tableCells(line)) {
      out.push("");
      continue;
    }
    out.push(line);
  }
  return out.join("\n");
}

// Inline code spans, with one to three backticks as delimiters, on a single line.
const stripInlineCode = (text) => text.replace(/(`{1,3})(?!`)[^\n]*?(?<!`)\1(?!`)/g, " ");

const UNCERTAIN =
  /\b(?:not recorded|not stated|not documented|not given|not supplied|not known|unknown|unclear|unsure|no reason|(?:do|does|did|is|are|was|were|have|has|had)(?:n't| not) (?:say|said|state|stated|record|recorded|document|documented|know|known|given|found|find|mention|mentioned|list|listed)|(?:don't|doesn't|didn't|haven't|hasn't|can't|cannot) (?:say|state|record|know|find|tell))\b/i;
const SPECULATIVE = /\b(?:probably|likely|maybe|perhaps|presumably|guess|assum\w*|might|may have|seems? to|suppos\w*)\b/i;
const CAUSAL =
  /\b(?:because|since|so that|in order to|due to|as a result|for (?:reliability|performance|cost|safety|stability|speed)|which (?:reduces|avoids|improves|prevents|helps)|to (?:reduce|avoid|improve|prevent|cut|limit|save|lower|speed|help|make|keep|handle|give|allow|ensure|cope|absorb|survive|tolerate))\b/i;

export function checkCandidate(candidate, fx = defaultFixture) {
  const results = [];
  const add = (id, ok, message) => results.push({ id, ok, message: ok ? "ok" : message });

  // 1. Protected identifiers, paths, version and hyphenated word survive verbatim.
  const missing = fx.protectedTokens.filter((t) => !candidate.includes(t));
  add("identifiers-present", missing.length === 0, `missing or altered: ${missing.map((t) => `"${t}"`).join(", ")}`);

  // 2. Code flag: literal form present, and no mangled variants (-dry-run, --dry run, —dry-run).
  add("flag-literal", candidate.includes(fx.flag), `literal "${fx.flag}" not found`);
  const bad = [];
  for (const m of candidate.matchAll(/([-\u2010-\u2015]*)dry([\s\-\u2010-\u2015]*)run/gi)) {
    if (m[1] !== "" && m[0] !== fx.flag) bad.push(m[0]);
  }
  add("flag-malformed", bad.length === 0, `mangled flag: ${bad.map((b) => `"${b}"`).join(", ")}`);

  // 3. Old -> new mapping, and not the reverse.
  add("mapping", anyMatch(fx.mapping.forward, candidate), "no statement that the old identifier became the new one");
  add("mapping-reversed", !anyMatch(fx.mapping.reversed, candidate), "old/new identifiers appear reversed");

  // 4. Value migration (3 -> 4, add 1).
  const vm = fx.valueMigration;
  add(
    "value-migration",
    anyMatch(vm.anyOf, candidate) && !anyMatch(vm.wrong, candidate),
    "migration of retry_limit=3 to max_attempts=4 (add 1) missing or wrong",
  );

  // 5. Conditions: scope and order of the replay, plus counts.
  const c = fx.conditions;
  add(
    "condition-scope",
    anyMatch(c.onlyDeadLetter, candidate) && !anyMatch(c.overBroad, candidate),
    "replay must be limited to dead-letter jobs",
  );
  add(
    "condition-order",
    anyMatch(c.dryRunFirst, candidate) && !anyMatch(c.dryRunAfter, candidate),
    "dry run must come first",
  );
  for (const k of fx.counts) {
    add(
      k.id,
      anyMatch(k.anyOf, candidate) && !(k.notGeneral && anyMatch(k.notGeneral, candidate)),
      "count missing or changed, or presented as what every run will list",
    );
  }

  // 6. Supported reasons retained.
  for (const r of fx.supportedReasons) add(`supported-reason:${r.id}`, anyMatch(r.anyOf, candidate), "supported reason or its effect dropped");

  // 7. Unknown reasons not stated as fact.
  const sentences = splitSentences(candidate);
  for (const u of fx.unknownReasons) {
    // A sentence counts as about the subject if it, or the sentence before it, matches
    // (so "It was raised to reduce load." right after "The default is now 5." is caught).
    // Causal wording is judged clause by clause, so an uncertainty phrase only excuses
    // the clause it sits in: "raised because it reduces load, but the notes do not say
    // why" still fails on its first clause. A guess word fails the whole sentence.
    const offenders = sentences.filter(
      (s, i) =>
        u.subject.every((re) => re.test(`${sentences[i - 1] ?? ""} ${s}`)) &&
        (SPECULATIVE.test(s) || splitClauses(s).some((c) => CAUSAL.test(c) && !UNCERTAIN.test(c))),
    );
    add(`unsupported-rationale:${u.id}`, offenders.length === 0, `states or guesses a reason the source does not give: "${offenders[0]}"`);
  }

  // 8. Prose dashes, ignoring Markdown structure, code and protected tokens (flag, paths, identifiers).
  let prose = stripInlineCode(stripMarkdownStructure(candidate));
  for (const t of [...fx.protectedTokens].sort((a, b) => b.length - a.length)) prose = prose.split(t).join(" ");
  const hits = fx.prose.forbidden.filter((f) => f.re.test(prose)).map((f) => f.name);
  add("prose-dashes", hits.length === 0, `found in prose: ${hits.join(", ")}`);

  return { ok: results.every((r) => r.ok), results };
}

export function formatReport(report) {
  const lines = report.results.map((r) => `${r.ok ? "PASS" : "FAIL"} ${r.id}${r.ok ? "" : `: ${r.message}`}`);
  lines.push(report.ok ? "RESULT: pass" : `RESULT: fail (${report.results.filter((r) => !r.ok).length})`);
  return lines.join("\n");
}

function main(argv) {
  const [arg, arg2] = argv;
  if (arg === "--conversation") {
    defaultFixture.turns.forEach((t, i) => console.log(`--- turn ${i + 1} (${t.role}) ---\n${t.text}\n`));
    return 0;
  }
  if (arg === "--example") {
    if (!["good", "bad", "note"].includes(arg2)) return usage();
    console.log(defaultFixture.expected[arg2 === "note" ? "requesterNote" : arg2]);
    return 0;
  }
  if (!arg || argv.length !== 1 || (arg.startsWith("-") && arg !== "-")) return usage();
  let text;
  try {
    text = readFileSync(arg === "-" ? 0 : arg, "utf8");
  } catch (e) {
    console.error(`cannot read ${arg}: ${e.message}`);
    return 2;
  }
  const report = checkCandidate(text);
  console.log(formatReport(report));
  return report.ok ? 0 : 1;
}

function usage() {
  console.error("usage: check.mjs <candidate-file | -> | --conversation | --example good|bad|note");
  return 2;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = main(process.argv.slice(2));

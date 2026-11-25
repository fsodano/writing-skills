import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { checkCandidate } from "./check.mjs";
import { fixture } from "./fixture.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const good = fixture.expected.good;

const failedIds = (text) => checkCandidate(text).results.filter((r) => !r.ok).map((r) => r.id);

// Apply a mutation and make sure it changed something, so tests cannot pass vacuously.
const mutate = (from, to) => {
  assert.ok(good.includes(from), `sample no longer contains: ${from}`);
  return good.replace(from, to);
};

test("fixture records four user turns and the invented facts", () => {
  assert.deepEqual(
    fixture.turns.map((t) => t.text).slice(1),
    ["make them human", "add why", "avoid --/em dashes in prose"],
  );
  assert.ok(fixture.supportedReasons.length >= 1);
  assert.ok(fixture.unknownReasons.length >= 1);
});

test("good sample passes every check", () => {
  const report = checkCandidate(good);
  assert.deepEqual(failedIds(good), []);
  assert.equal(report.ok, true);
});

test("good sample is paste-ready: no tags, opener filler, extra claims or notes about the notes", () => {
  assert.doesNotMatch(good, /\b(?:source|evidence)\s*:/i);
  assert.doesNotMatch(good, /heads up|one-line|stuck|the notes|not guessing|not recorded|nobody recorded|only handles/i);
  assert.equal(checkCandidate(good).ok, true);
});

test("the requester note carries the missing-reason message, outside the ticket body", () => {
  assert.match(fixture.expected.requesterNote, /no reason for the new default of 5/);
  assert.ok(!good.includes(fixture.expected.requesterNote));
});

test("'Heads up' is valid when added: it is not banned", () => {
  const text = mutate("In 4.2,", "Heads up: in 4.2,");
  assert.match(text, /^Heads up: in 4\.2,/);
  assert.equal(checkCandidate(text).ok, true);
});

test("ordinary hyphens, counts and reworded prose are not penalised", () => {
  const text = mutate(
    "Then run it again without the flag.",
    "Then re-run it without the flag. This is a well-known one-off step across 3 environments.",
  );
  assert.equal(checkCandidate(text).ok, true);
});

test("a paraphrase that keeps the declared tokens passes (no verbatim quote needed)", () => {
  const text = [
    "Release 4.2 renamed `queue.retry_limit` to `queue.max_attempts`.",
    "The old name suggested a total number of tries, yet the worker made one extra attempt, so `retry_limit=3` gave 4 attempts. Add 1 when you migrate.",
    "The default moved from 4 attempts to 5.",
    "Use `scripts/replay-jobs.sh` for jobs in `dead-letter` only. Do a dry run first with `--dry-run` (on staging it showed 12 jobs), then run it again without the flag.",
  ].join("\n");
  assert.deepEqual(failedIds(text), []);
});

test("the illustrative bad answer fails for several reasons", () => {
  const ids = failedIds(fixture.expected.bad);
  for (const id of ["identifiers-present", "mapping", "prose-dashes", "unsupported-rationale:default-5", "flag-malformed", "value-migration", "condition-scope"]) {
    assert.ok(ids.includes(id), `expected ${id} in ${ids}`);
  }
});

test("missing technical identifier fails", () => {
  const text = mutate("`scripts/replay-jobs.sh`", "the replay script");
  assert.ok(failedIds(text).includes("identifiers-present"));
});

const RENAME_REASON =
  "The old name read like a total number of tries, but the worker allowed one extra attempt after the first, so `retry_limit=3` really meant 4 attempts. ";

test("a natural paraphrase of the supported rename reason passes, with either apostrophe", () => {
  for (const apostrophe of ["'", "\u2019"]) {
    const text = mutate(
      RENAME_REASON,
      `The design review flagged the mismatch: \`retry_limit=3\` looked like three attempts, but the worker could try four times because the first attempt didn${apostrophe}t count. `,
    );
    assert.deepEqual(failedIds(text), [], JSON.stringify(apostrophe));
  }
  // Each half works alone: the contrast, and the cause.
  assert.deepEqual(
    failedIds(mutate(RENAME_REASON, "`retry_limit=3` looked like 3 attempts, but the worker could try 4 times. ")),
    [],
  );
  assert.deepEqual(
    failedIds(mutate(RENAME_REASON, "The worker ran four attempts because the first attempt did not count. ")),
    [],
  );
});

test("reversed counts or unrelated mentions do not count as the supported rename reason", () => {
  for (const to of [
    // counts reversed
    "`retry_limit=3` looked like four attempts, but the worker could try three times. ",
    "The worker ran three attempts because the first attempt didn\u2019t count. ",
    // reversed counts, with the cause clause present in the same sentence
    "`retry_limit=3` looked like four attempts, but the worker could try three times because the first attempt didn\u2019t count. ",
    // a "but ... four" with no unit, and one not tied to the old value
    "`retry_limit=3` is shown in the example, but the worker log shows four lines. ",
    "Three attempts is the usual pattern, but four times is rare. ",
    // the old value is not the one named
    "`retry_limit=5` looked like five attempts, but the worker could try four times. ",
    // the cause clause negated the other way
    "The worker ran four attempts and the first attempt counted. ",
  ]) {
    assert.deepEqual(failedIds(mutate(RENAME_REASON, to)), ["supported-reason:rename-reason"], to);
  }
});

test("changed technical identifier fails", () => {
  for (const [from, to] of [
    ["`scripts/replay-jobs.sh`", "`scripts/replay_jobs.sh`"],
    ["`queue.max_attempts`. The old", "`queue.max_retries`. The old"],
  ]) {
    assert.ok(failedIds(mutate(from, to)).includes("identifiers-present"), from);
  }
});

test("single-hyphen word is preserved", () => {
  for (const to of ["`dead letter`", "`dead_letter`"]) {
    assert.ok(failedIds(mutate("`dead-letter`", to)).includes("identifiers-present"), to);
  }
});

test("reversed old/new mapping fails", () => {
  const text = mutate("`queue.retry_limit` is now `queue.max_attempts`", "`queue.max_attempts` is now `queue.retry_limit`");
  const ids = failedIds(text);
  assert.ok(ids.includes("mapping"));
  assert.ok(ids.includes("mapping-reversed"));
});

test("wrong value migration fails", () => {
  const text = mutate(
    "migrate by adding 1: `retry_limit=3` becomes `max_attempts=4`",
    "keep the same number: `retry_limit=3` becomes `max_attempts=3`",
  );
  assert.ok(failedIds(text).includes("value-migration"));
});

test("changed replay scope fails", () => {
  const text = mutate("only for `dead-letter` jobs.", "for every job, including `dead-letter` jobs.");
  assert.ok(failedIds(text).includes("condition-scope"));
  const dropped = mutate(" only for `dead-letter` jobs.", ".");
  assert.ok(failedIds(dropped).includes("condition-scope"));
});

test("changed replay order fails", () => {
  const text = mutate("Run it with `--dry-run` first;", "Run it with `--dry-run` after;");
  assert.ok(failedIds(text).includes("condition-order"));
});

test("changed count fails", () => {
  assert.ok(failedIds(mutate("listed 12 jobs", "listed 21 jobs")).includes("staging-count"));
});

test("presenting the staging count as what every run will list fails", () => {
  for (const to of ["should list 12 jobs", "will always list 12 jobs", "expect 12 jobs"]) {
    assert.deepEqual(failedIds(mutate("listed 12 jobs", to)), ["staging-count"], to);
  }
  // Reporting it as an observation passes, in either tense.
  for (const to of ["showed 12 jobs", "lists 12 jobs on staging"]) {
    assert.deepEqual(failedIds(mutate("listed 12 jobs", to)), [], to);
  }
});

test("dropping the supported reason fails", () => {
  const text = mutate(
    "The old name read like a total number of tries, but the worker allowed one extra attempt after the first, so `retry_limit=3` really meant 4 attempts. ",
    "",
  );
  assert.deepEqual(failedIds(text), ["supported-reason:rename-reason"]);
});

const DEFAULT_SENTENCE = "The default also went from 4 attempts to 5.";

test("stating a reason for the unrecorded default fails", () => {
  const text = mutate(DEFAULT_SENTENCE, "The default also went from 4 attempts to 5 to reduce load on the broker.");
  assert.deepEqual(failedIds(text), ["unsupported-rationale:default-5"]);
});

test("a reason in the sentence after the default change fails", () => {
  const text = mutate(DEFAULT_SENTENCE, `${DEFAULT_SENTENCE} It was raised because it cuts broker load.`);
  assert.deepEqual(failedIds(text), ["unsupported-rationale:default-5"]);
});

test("guessing a reason fails even next to a hedge", () => {
  const text = mutate(DEFAULT_SENTENCE, "The default also went from 4 attempts to 5. The notes don't say why, but it was probably to cut broker load.");
  assert.deepEqual(failedIds(text), ["unsupported-rationale:default-5"]);
});

test("an uncertainty disclaimer in the same sentence does not mask a stated reason", () => {
  for (const to of [
    "The default also went from 4 attempts to 5 because it reduces load, but the notes do not say why.",
    "It was raised because it reduces load, but the notes do not say why.",
    "The default also went from 4 attempts to 5 because it reduces load, and the reason is not recorded.",
    "The default also went from 4 attempts to 5 to reduce load, though I haven't checked the replay docs.",
  ]) {
    const text = mutate(DEFAULT_SENTENCE, to.startsWith("It was") ? `${DEFAULT_SENTENCE} ${to}` : to);
    assert.deepEqual(failedIds(text), ["unsupported-rationale:default-5"], to);
  }
});

test("saying the reason is unknown, without stating one, passes", () => {
  for (const to of [
    "The default also went from 4 attempts to 5, but nobody recorded why.",
    "The default also went from 4 attempts to 5; the reason was not recorded.",
    `${DEFAULT_SENTENCE} The reason for the 5 is unknown.`,
  ]) {
    const text = mutate(DEFAULT_SENTENCE, to);
    assert.deepEqual(failedIds(text), [], to);
  }
});

test("em dash in prose fails", () => {
  const text = mutate("In 4.2,", "In 4.2 —");
  assert.ok(failedIds(text).includes("prose-dashes"));
});

test("ASCII double hyphen in prose fails", () => {
  const text = mutate("In 4.2,", "In 4.2 --");
  assert.ok(failedIds(text).includes("prose-dashes"));
});

test("the literal flag is not mistaken for a prose dash, in backticks or bare", () => {
  assert.ok(good.includes("`--dry-run`"));
  assert.equal(checkCandidate(good).ok, true);
  assert.equal(checkCandidate(mutate("`--dry-run`", "--dry-run")).ok, true);
});

// Markdown structure. These append blocks to the good sample, so every other check
// must still pass and only the dash check is in play.
const withBlock = (block) => `${good}\n\n${block}`;
const TABLE = "| Old key | New key |\n| --- | --- |\n| `queue.retry_limit` | `queue.max_attempts` |";

test("Markdown thematic breaks are not prose dashes", () => {
  for (const rule of ["---", "-----", "- - -", "---   ", "  ---"]) {
    assert.deepEqual(failedIds(withBlock(`${rule}\n\nDone.`)), [], JSON.stringify(rule));
  }
  // Setext heading underline.
  assert.deepEqual(failedIds(`${good}\n\nNext steps\n---\nDone.`), []);
});

test("Markdown table delimiter rows are not prose dashes", () => {
  assert.deepEqual(failedIds(withBlock(TABLE)), []);
  assert.deepEqual(failedIds(withBlock("| Old | New |\n| :--- | ---: |\n| a | b |")), [], "alignment colons");
  assert.deepEqual(failedIds(withBlock("| A | B | C |\n|:-:|:-:|:-:|\n| 1 | 2 | 3 |")), [], "compact, centred");
  assert.deepEqual(failedIds(withBlock("Old key | New key\n--- | ---\nx | y")), [], "no outer pipes");
});

test("a fenced code block may contain a double-hyphen flag", () => {
  const fence = "```sh\nscripts/replay-jobs.sh --dry-run --verbose\n```";
  assert.deepEqual(failedIds(withBlock(fence)), []);
  assert.deepEqual(failedIds(withBlock("```\n--verbose\n```")), [], "no info string");
});

test("tilde fences and longer fences work, and the closing fence must match", () => {
  assert.deepEqual(failedIds(withBlock("~~~sh\nscripts/replay-jobs.sh --verbose\n~~~")), []);
  assert.deepEqual(failedIds(withBlock("````md\n```\n--verbose\n```\n````")), [], "inner shorter fence does not close");
  // A tilde fence is not closed by backticks, so the double hyphen stays inside it...
  assert.deepEqual(failedIds(withBlock("~~~\n--verbose\n```\n--other\n~~~")), []);
  // ...and text after the real close is prose again.
  assert.deepEqual(failedIds(withBlock("~~~\n--verbose\n~~~\nThen -- done.")), ["prose-dashes"]);
});

test("a double hyphen after a closed fence, or beside a table, is still prose", () => {
  assert.deepEqual(failedIds(withBlock("```\n--verbose\n```\n\nThen run it -- carefully.")), ["prose-dashes"]);
  assert.deepEqual(failedIds(withBlock(`${TABLE}\n\nThen run it -- carefully.`)), ["prose-dashes"]);
});

test("ordinary prose double hyphens and em dashes are still rejected next to Markdown structure", () => {
  for (const to of [
    "Run it first -- then check.",
    "Run it first — then check.",
    "--",
    "text --- more text",
    "a | -- | b",
  ]) {
    assert.deepEqual(failedIds(withBlock(`---\n\n${to}`)), ["prose-dashes"], to);
  }
  // Dash content inside a table cell is still prose.
  assert.deepEqual(failedIds(withBlock("| Old | New |\n| --- | --- |\n| a -- b | c |")), ["prose-dashes"]);
  assert.deepEqual(failedIds(withBlock("| Old | New |\n| --- | --- |\n| a — b | c |")), ["prose-dashes"]);
});

test("delimiter-looking lines that are not a table delimiter are still checked", () => {
  // No header row above it.
  assert.deepEqual(failedIds(withBlock("| --- | --- |")), ["prose-dashes"]);
  // Header row has a different number of cells.
  assert.deepEqual(failedIds(withBlock("| A | B | C |\n| --- | --- |")), ["prose-dashes"]);
  // Two dashes alone are not a thematic break.
  assert.deepEqual(failedIds(withBlock("--")), ["prose-dashes"]);
});

test("inline code with double backticks may contain a double hyphen", () => {
  assert.deepEqual(failedIds(withBlock("Also try ``scripts/replay-jobs.sh --verbose`` here.")), []);
});

test("broken or missing flag fails", () => {
  const variants = ["`-dry-run`", "`--dry run`", "`—dry-run`", "`--dryrun`", "the dry-run option"];
  for (const to of variants) {
    const ids = failedIds(mutate("`--dry-run`", to));
    assert.ok(ids.includes("flag-literal") || ids.includes("identifiers-present"), `${to}: ${ids}`);
  }
  for (const to of ["`-dry-run`", "`--dry run`", "`—dry-run`"]) {
    assert.ok(failedIds(mutate("`--dry-run`", to)).includes("flag-malformed"), to);
  }
});

test("a dash introduced while keeping the flag intact is reported as a dash only", () => {
  const ids = failedIds(mutate("Then run it again", "Then -- run it again"));
  assert.deepEqual(ids, ["prose-dashes"]);
});

test("CLI: file path, stdin, exit codes", () => {
  const cli = join(here, "check.mjs");
  const dir = mkdtempSync(join(tmpdir(), "ticket-comments-"));
  try {
    const goodPath = join(dir, "good.txt");
    const badPath = join(dir, "bad.txt");
    writeFileSync(goodPath, good);
    writeFileSync(badPath, fixture.expected.bad);
    assert.equal(spawnSync(process.execPath, [cli, "--example", "good"], { encoding: "utf8" }).stdout.trim(), good);
    assert.equal(spawnSync(process.execPath, [cli, "--example", "note"], { encoding: "utf8" }).stdout.trim(), fixture.expected.requesterNote);

    const ok = spawnSync(process.execPath, [cli, goodPath], { encoding: "utf8" });
    assert.equal(ok.status, 0, ok.stdout + ok.stderr);
    assert.match(ok.stdout, /RESULT: pass/);

    const fail = spawnSync(process.execPath, [cli, badPath], { encoding: "utf8" });
    assert.equal(fail.status, 1);
    assert.match(fail.stdout, /FAIL prose-dashes/);

    const stdin = spawnSync(process.execPath, [cli, "-"], { input: good, encoding: "utf8" });
    assert.equal(stdin.status, 0);

    assert.equal(spawnSync(process.execPath, [cli], { encoding: "utf8" }).status, 2);
    assert.equal(spawnSync(process.execPath, [cli, join(dir, "missing.txt")], { encoding: "utf8" }).status, 2);

    const conv = spawnSync(process.execPath, [cli, "--conversation"], { encoding: "utf8" });
    assert.equal(conv.status, 0);
    assert.match(conv.stdout, /avoid --\/em dashes in prose/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

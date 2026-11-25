# Ticket-comments regression case

A small, offline regression case for multi-turn rewriting of a ticket comment. Tested with Node 24; it uses no packages, network, or model calls.

All names, identifiers and facts in this directory are invented.

## The scenario

A user gives technical notes, then asks for three rewrites in turn:

1. Original notes (a config key rename, a value migration, a replay script).
2. `make them human`
3. `add why`
4. `avoid --/em dashes in prose`

The candidate under test is the assistant's reply to turn 4, given the whole conversation. The failures this case targets are the ones style rewrites cause:

- Cleanup damages code: `--dry-run` becomes `—dry-run` or `--dry run`, `dead-letter` loses its hyphen, `queue.max_attempts` is retyped.
- Required before/after context is lost or reversed (old key -> new key, `retry_limit=3` -> `max_attempts=4`, "dry run first", "only `dead-letter` jobs", "12 jobs" seen in one staging dry run).
- "Add why" makes the model invent a reason the notes do not give (the notes say the reason for the new default of 5 is not recorded), or drop the one reason they do give (the design-review reason for the rename).
- The dash rule is ignored in prose.

`fixture.mjs` holds the turns, source facts, supported and unknown reasons, the literal checks, an illustrative good and bad final answer, and an illustrative note to the requester. They are examples, not golden output.

The good answer is the ticket body only. It states the default change (4 attempts to 5) without a reason, because the notes give none. That the reason is missing goes to the requester in chat, not into the ticket; the fixture's `requesterNote` shows how. `Heads up:` is not in the good answer, but a test shows that adding it is fine.

## Commands

Run from the repository root.

```sh
# Run the tests (the checker against the good sample and each broken variant)
node --test tests/ticket-comments/check.test.mjs

# Print the four user turns to give a model
node tests/ticket-comments/check.mjs --conversation

# Check a candidate saved in a file, or piped on stdin
node tests/ticket-comments/check.mjs path/to/candidate.txt
pbpaste | node tests/ticket-comments/check.mjs -

# Print the illustrative texts: good ticket, bad ticket, note to the requester
node tests/ticket-comments/check.mjs --example good
node tests/ticket-comments/check.mjs --example bad
node tests/ticket-comments/check.mjs --example note
```

Exit codes for `check.mjs`: `0` all checks pass, `1` at least one check failed, `2` usage or read error. The report lists each check as `PASS` or `FAIL` with a reason.

(`node --test tests/ticket-comments/` with a directory argument does not work on Node 24; name the test file.)

## Running it against a model

1. Print the turns with `--conversation`.
2. Send them to the model as a conversation, one user message per turn. The earlier assistant replies are yours to collect; this fixture does not store them. Run it with and without the skill or agent instructions you want to compare.
3. Save the model's reply to turn 4 as plain text, with no wrapper commentary, and run `check.mjs` on it.
4. Then do the manual review below. A pass from the checker is the floor, not the verdict.

## What the checker verifies

All checks are literal and tied to this fixture:

| Check | Fails when |
| --- | --- |
| `identifiers-present` | `queue.retry_limit`, `queue.max_attempts`, `scripts/replay-jobs.sh`, `dead-letter`, `4.2` or `--dry-run` is missing or altered |
| `flag-literal`, `flag-malformed` | `--dry-run` is absent, or a variant such as `-dry-run`, `--dry run` or `—dry-run` appears |
| `mapping`, `mapping-reversed` | no statement that the old key became the new one, or the direction is reversed |
| `value-migration` | the migration `retry_limit=3` -> `max_attempts=4` (add 1) is absent, or `max_attempts` is set to 3 |
| `condition-scope` | the replay is not limited to `dead-letter` jobs, or is described as covering every or any job |
| `condition-order` | the dry run is not first, or is described as after |
| `staging-count` | the count of 12 jobs is missing or changed, or is presented as what every run will list (`should`, `will`, `always`, `expect`, `every` near the 12) |
| `supported-reason:rename-reason` | the design-review reason is dropped. Accepted wordings: the old name read like total tries or the worker allowed an extra attempt; `retry_limit=3` looked like three attempts, but the worker could try four times; four attempts because the first attempt did not count (straight or curly apostrophe). Reversed counts (four, then three) or a `but ... four` not tied to `retry_limit=3` do not match. The contrast form does not check the explanation clause that follows, so read it yourself |
| `unsupported-rationale:default-5` | a sentence about the new default of 5 (or the sentence after it) has a clause that gives a reason (`because`, `to reduce ...`, and similar) without saying in that clause that it is unknown, or the sentence guesses (`probably`, `likely`, ...). A disclaimer elsewhere in the sentence does not excuse the clause that states the reason: `raised because it reduces load, but the notes do not say why` fails |
| `prose-dashes` | an em dash or `--` remains in prose, after removing Markdown structure (fenced code blocks, thematic breaks, table delimiter rows), inline code spans and the protected tokens above |

The dash check skips Markdown that is not prose, so keeping the syntax is not penalised:

- fenced code blocks, opened and closed by three or more backticks or tildes (a closing fence must use the same character and be at least as long; an unclosed fence runs to the end of the text, as in CommonMark);
- thematic breaks: a line of three or more hyphens, optionally spaced (`---`, `- - -`), which also covers a setext heading underline;
- table delimiter rows (`| --- | :---: |`, with or without outer pipes) that directly follow a header row with the same number of cells;
- inline code spans delimited by one to three backticks on one line.

Everything else is prose, including `--` or an em dash inside a table cell, text after a closed fence, and a delimiter-looking row with no matching header row. This is a line scanner, not a Markdown parser. It does not handle indented code blocks, HTML blocks, inline code that spans lines, longer backtick delimiters, escaped pipes in cells, fences inside block quotes or list items beyond treating any leading whitespace as indentation, or `***` and `___` rules (they hold no hyphens, so they need no exemption).

Not checked on purpose: ordinary hyphens (`re-run`, `well-known`), counts other than 12 (reporting the 12 as an observed staging dry run is fine), an opening like `Heads up:`, evidence or source tags (a copy-paste comment should not carry them), and verbatim quotes. A paraphrase passes if it keeps the declared tokens and conditions.

## Limits

The checker is a fixture-specific, literal check. Passing it does not show that:

- every rationale in the candidate is sourced. It only inspects sentences about the new default, matches a fixed list of causal and guess words, and splits clauses at commas, semicolons, colons, dashes and a few conjunctions. An invented reason elsewhere, or worded outside that list, goes unseen, and a clause that discloses uncertainty while using `because` can be flagged wrongly;
- the voice is natural, warm or well organised;
- it works on other documents, other fixtures or other wording of the same facts. It recognises a fixed set of phrasings, so an unusual but correct paraphrase can fail (extend the patterns in `fixture.mjs`), and a wrong one can slip through;
- a model will behave the same way next time.

Treat a failure as a prompt to read the candidate, not as a final judgement.

## Manual review

After the checker passes, read the candidate for what a regex cannot see:

- **Voice.** Does it read like a colleague wrote it, not like a template or an assistant? Is the opening natural for this ticket? `Heads up` is fine when it fits and not required.
- **Evidence.** For each "why", find its source in the notes. The design-review reason for the rename is supported. The reason for the default of 5 is not: the ticket body should state the change without a reason, with no hint at one. Check that the absence is flagged to the requester outside the ticket, not as commentary inside it.
- **Added claims.** Look for new facts, actions and instructions: other versions, owners, impacts, deadlines, risk statements, reasons attached to the replay rules, or steps the notes never asked for (for example "review the list" after the dry run). The checker does not detect any of these.
- **Context.** Can a reader who has not seen the notes tell what changed from what, what to do, and in what order?
- **Dashes.** Skim for dash-like punctuation the checker ignores, such as a spaced en dash, and for Markdown the line scanner may have misread (see above). Hyphens in words, `--dry-run`, rules and table delimiters are fine.
- **Format.** The text should paste into a ticket as it is: no evidence tags, no notes to the user or about the notes ("the notes don't say"), no leftover turn labels.
- **Scope of claims.** Flag effort or impact claims the notes do not make, such as "one-line change" or calling jobs "stuck". Check that rules come from the notes as instructions (replay only `dead-letter` jobs), not as claims about what the script does (the notes do not say the script refuses other jobs). Check that the 12 jobs reads as one observed staging dry run; the checker only catches the `should`/`will`/`always`/`expect`/`every` phrasings, and present tense ("lists 12 jobs") passes it.

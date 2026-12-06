# Worked ADR pair

Two versions of one decision: `good-adr.md` follows the `writing` skill, and `bad-adr.md` repeats the mistakes an AI draft usually makes. Diffing them shows what the skill changes. Running the checker on them shows what a regex can and cannot see. `session-store.mjs` is illustrative code the bad version contradicts.

All names, identifiers and facts in this directory are invented.

## The scenario

A team wants to stop signing customers out in bulk. Sessions today are signed cookies, so the server has no record of what it issued: ending one stolen session means rotating the signing key, which ends every session. The proposal moves session data to Redis and leaves only an opaque identifier in the cookie.

The decision itself is not the point. Any ADR with a current state, one proposed mechanism, two rejected alternatives, a dependency, and a risk would work.

## Compare the two

```sh
diff tests/adr/bad-adr.md tests/adr/good-adr.md
```

The bad version fails in two ways. Mechanical defects are the ones a script can catch, and `fixture.mjs` lists them. Substantive defects need a reader, and the same file lists those with the rule each one violates.

## Commands

Run from the repository root.

```sh
# Run the tests: good passes, bad triggers every listed check
node --test tests/adr/check.test.mjs

# Calibrate the pair and print what was found
node tests/adr/check.mjs --calibrate

# List the defects only a reader catches, with the rule each violates
node tests/adr/check.mjs --defects

# Check any candidate document
node tests/adr/check.mjs path/to/candidate.md
```

Exit codes for `check.mjs`: `0` clean, `1` findings or a calibration failure, `2` usage or read error.

## Mechanical defects

`check-doc.py` reports these against `bad-adr.md`:

| Check | Seeded defect |
| `title-case` | `ADR: Session Storage Migration`, `Current Architecture Overview`, `The Problem Today`, `Proposed Architecture And Rollout` |
| `banned-word` | `seamlessly` |
| `significance-tag` | `, enabling faster incident response` |
| `snapshot-date` | `As of November 2025` |
| `ticket-link` | `AUTH-412` written as plain text |
| `bare-code` | `S07` used without an expansion |
| `anchor` | `](#proposed-design)` points at no heading |
| `latex-arrow` | a LaTeX arrow instead of `->` |

## Substantive defects

No check reports these. `node tests/adr/check.mjs --defects` prints the list with the rule each one breaks:

- `Status: Proposed` header. ADR status belongs to the PR lifecycle.
- Option C introduced before Options A and B exist.
- Environment variables inside the non-technical summary.
- Prototype behavior stated as if it were current production behavior.
- `The team confirmed the approach` with no named source.
- `Cookies expire after 30 minutes` and `can already revoke a single device`, which `session-store.mjs` contradicts: it sets an eight-hour lifetime and returns `false` from `canRevokeOneSession`.
- Session replay debugging listed as motivation although the proposal does not fix it.
- `Continuous monitoring of Redis dashboards will prevent incidents` invents a mitigation.
- A code snippet with no statement of where it comes from.
- `Section 3 covers the rollout` sends the reader elsewhere for a mechanism.
- A seven-participant `sequenceDiagram` with abbreviations (`CDN`, `SESS`, `PG`, `RDS`) and no legend.
- `zero user-visible impact` is an absolute claim the proposal cannot support.

## What this pair does not prove

- That the `writer` and `explainer` agents improve a draft. Nothing here calls a model.
- That a candidate rewrite is good. A clean run means the mechanical floor is met, not that the argument is sound.
- That the defect list is complete. It covers the mistakes this fixture seeds.

Use the pair as a reference and as a regression test for the checker. Judge a rewrite by reading it against the rules in `skills/writing/SKILL.md`.

# Contributing

This repository holds instructions for coding agents: skills, two agent prompts, and a checker. The rules below keep it from turning into a pile of opinions.

## Ground rules

- **Every rule names the failure it prevents.** A rule without a failure mode cannot be tested, so it does not belong in a skill. Write the bad sentence, then the fix.
- **Mechanical rules become checks.** If a rule can be detected by a script, add it to `skills/writing/scripts/check-doc.py` and cover it in `tests/`. Judgment belongs in prose; repetition belongs in code.
- **Quoted bad examples are not defects.** Skill files quote the phrases they ban. That is why `./check.sh` skips `skills/*/SKILL.md` in the phrase checks: those files are the rule catalog, not artifacts under review.
- **Keep the loop honest.** The `writer` and `explainer` pair is about catching what a single pass misses. Do not describe it as verified output; see `tests/adr/README.md` for what is and is not proven.

## Before a pull request

```sh
./check.sh            # tests and mechanical doc checks
./check.sh --render   # also render every Mermaid diagram
```

Both must pass. Findings in `README.md`, `CONTRIBUTING.md`, `agents/*.md`, and `tests/*/README.md` fail the run. Each finding is either fixed or consciously accepted, never ignored silently.

## Adding or changing a skill

1. Create `skills/<id>/SKILL.md`. The directory name is the skill ID; keep it lowercase kebab-case.
2. Frontmatter needs `name` equal to the directory name and a `description` long enough for a model to decide when to load the skill. `tests/manifest/` enforces both.
3. List the skill in `skills/index.json` with every file the skill needs at runtime. Files not listed are not downloaded by an HTTP catalog, so a script referenced from `SKILL.md` must appear there.
4. Increment that entry's `version` whenever any listed file changes. OpenCode caches a catalog skill until the version changes.
5. Add a row to the skills table in `README.md`.
6. When a rule changes model behavior, run the local model evaluation in [`evals/`](./evals/README.md) with and without the skill and read the failures, not only the score. It needs an authenticated local `opencode` CLI and is not part of `./check.sh`.

## Adding a check

1. Add the check to `skills/writing/scripts/check-doc.py` and to its module docstring. Every check must skip fenced code blocks unless it is meant to inspect code.
2. Extend `tests/adr/bad-adr.md` with an example of the defect, or add a fixture under `tests/`.
3. Add the check to the expected list in `tests/adr/fixture.mjs` if the worked pair should trigger it.
4. Prefer warnings over verdicts when a word has legitimate uses. `discouraged-word` findings carry a reason for that purpose.

## Changing the agents

`agents/writer.md` and `agents/explainer.md` share the rule set in `skills/writing`. When a rule changes, check both prompts for a contradicting sentence, and keep their permission blocks in step with what the prompts claim. An agent that says it is read-only must not hold edit permissions it never uses.

After editing either agent, regenerate the Claude Code copies:

```sh
node scripts/export-claude-agents.mjs
```

`tests/export/` fails when the copies are stale.

## Scope

Keep the repository about writing and explaining text. A new skill should reuse the `writing` skill rather than restating it.

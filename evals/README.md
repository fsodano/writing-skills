# Writing-skill evaluation

A local, model-in-the-loop evaluation of `skills/writing/SKILL.md`. It complements the offline regression tests in `tests/`: those test the checker and fixtures, while this suite tests whether capable models produce clear writing for humans when the skill is in context.

## What it measures

- **Deterministic floor:** task-specific facts, identifiers, conditions, forbidden claims, word limits, and `check-doc.py` findings.
- **Independent review:** a blind pairwise judge scores the baseline and skill outputs for clarity, structure, evidence, voice, concision, and format, and picks the clearer one.

Task-specific checks catch things like an invented rationale, a dropped `mode=lenient` condition, a leaked internal hostname, a missing migration factor, or an environment variable inside a non-technical summary. They cannot judge whether prose reads naturally; the judge covers that, and its limits are listed below.

## Dataset

`dataset.mjs` holds 48 invented tasks, four in each of 12 categories:

| Category | Count | Covers |
| :--- | ---: | :--- |
| `adr` | 4 | ADRs with contradictions, prototype claims, unresolved dependencies, and risks with no mitigation |
| `pr` | 4 | PR descriptions with supported reasons, missing reasons, preserved conditions, and verification-dump traps |
| `commit` | 4 | Commit messages that explain why, including one with no recorded reason |
| `ticket` | 4 | Ticket comments, multi-turn feedback, concrete affected items, bug reports, and incident updates |
| `explain` | 4 | Regex rules, SQL joins, config precedence, and middleware bugs with concrete traces |
| `exec` | 4 | Leadership summaries that must keep code and internal identifiers out |
| `release` | 4 | Release notes, deprecations, breaking changes, and filtered changelogs |
| `support` | 4 | External replies that must omit secrets, internal paths, and internal politics |
| `runbook` | 4 | Ordered procedures with exact commands, failure branches, and missing sections |
| `rewrite` | 4 | Removing machine tells, listicles, hedging, and filler while keeping facts |
| `chat` | 4 | Short replies that lead with the answer and name concrete items |
| `spec` | 4 | Specs, migration plans, diagrams, and postmortems with honest unknowns |

All names, ticket keys, hosts, and figures are synthetic.

## Running it

Requirements: Node 24, Python 3, an authenticated `opencode` CLI, and `sqlite3`. The runner uses a temporary home without global skills or `AGENTS.md`, copies the local provider credential, and injects the skill only in the `skill` condition.

```sh
node evals/run.mjs \
  --models opencode/claude-sonnet-5-5,opencode/gpt-5.5,opencode-go/gemini-4-argon,opencode-go/qwen3.8-max,opencode-go/deepseek-v4.1-flash \
  --conditions baseline,skill \
  --judge opencode/claude-opus-5-5 \
  --out evals/runs/v1 \
  --concurrency 8
```

Useful options:

- `--tasks id1,id2` runs a subset. `--phase generate` or `--phase judge` resumes one phase.
- `--repeat 2` runs each task more than once to measure variance.
- Outputs and judgments cache under `--out`; rerun after a prompt or skill change with a new `--out` directory.
- `summary.md` and `summary.json` contain pass rates and judge wins per model and category.

The runner is for local evaluation, not CI: it calls models and needs credentials. The offline tests for the dataset and scorer run in `./check.sh`.

## Classifying why a response is good or bad

The judge picks a winner; Jev (TypeSafe's System One model) labels why. `jev-questions.mjs` holds the question set: a primary quality category (`clear-and-complete`, `missing-required-fact`, `unsupported-or-invented-claim`, `too-long`, `machine-sounding`, `poor-structure`, `wrong-format`), whether the reader would need a follow-up, whether source numbers survived, whether it invents rationale or a guarantee, a length verdict, and an overall clarity score.

Jev answers through the `classify` tool in the OpenCode/OpenChamber agent runtime, not from a shell script. For each candidate, call classify with those questions on the candidate text and save the answer object as `<run>/classifications/<model>/<condition>/<task-id>.json` with `taskId`, `model`, `condition`, and `answers`. Then:

```sh
node evals/classify.mjs evals/runs/v2
```

It writes `classification-summary.md`: category counts, follow-up and invention rates, length verdicts, mean clarity, and how often the skill output is clear where the baseline is not.

## Judge rubric

The judge receives the task request, source material, task-specific focus, and two candidates in randomized blind order. It scores each 1 to 5 on:

- `clarity`: can a busy reader state the main point after one read?
- `structure`: prerequisite order, logical flow, useful headings and lists, standalone sections.
- `evidence`: fidelity to the source, sourced numbers, honest unknowns, no invented rationale or mitigation.
- `voice`: human-sounding prose without machine-writing tells or filler.
- `concision`: proportional length; every sentence earns its place.
- `format`: matches the requested artifact and audience.

## Limits

- Passing the deterministic floor is necessary, not sufficient. A clean run does not prove the prose is good.
- The judge is one model with one rubric. Its verdicts are a signal, not ground truth; read the sampled failures before changing a rule.
- Each condition is one generation with no tools, at a fixed prompt. Results show what a model does with the skill text in context, not how an agent discovers and applies the skill over a long session.
- The dataset is synthetic and written by the same author as the skill; it cannot cover every domain or reader.

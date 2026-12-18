# writing-skills

[![CI](https://github.com/fsodano/writing-skills/actions/workflows/ci.yml/badge.svg)](https://github.com/fsodano/writing-skills/actions/workflows/ci.yml)

Reusable AI coding-agent skills, two specialist agent prompts (`writer` and `explainer`), and an `AGENTS.md` snippet for technical writing, architecture diagrams, code explanations, and note summarization.

The core writing and explanation workflow targets two problems described in Margaret Storey's Triple Debt Model ([arXiv:2603.22106](https://arxiv.org/abs/2603.22106)):

- **Cognitive debt**: the erosion of shared mental models across a team when code and documents are produced faster than people can understand them.
- **Intent debt**: missing externalized rationale, goals, and constraints that humans and coding agents need to change a system safely.

## The problem

Left alone, an AI drafting an ADR or technical proposal usually produces a single-pass document that reads like raw implementation notes:

- It opens with internal environment variables, repository slugs, or option letters (`Option C`, `Option D`) without establishing what came before them.
- It mixes current production behavior, prototype experiments, and unbuilt proposals in the same tense.
- It lists unsolved problems as motivation for a proposal that does not fix them, or invents vague mitigations.
- It packs an entire multi-system lifecycle into a wide sequence diagram with cryptic abbreviations.

Fixing those drafts by hand takes hours because the structure itself is out of order. This repository encodes the skills, multi-pass drafting process, and cold-reader audit needed to produce clear, self-contained technical documents consistently.

## What is inside

### Skills

All four skills use the standard `SKILL.md` format and work across OpenCode, Claude Code, Codex, Cursor, and any `.agents/skills`-compatible tool.

| Skill | File | Purpose |
| :--- | :--- | :--- |
| `writing` | [`skills/writing/SKILL.md`](./skills/writing/SKILL.md) | Core writing, editing, diagram, and technical-explanation rules plus a pre-output check for ADRs, specs, PRs, commits, tickets, and explanations. Ships [`scripts/check-doc.py`](./skills/writing/scripts/check-doc.py), a report-only checker for Markdown. |
| `c4-diagrams` | [`skills/c4-diagrams/SKILL.md`](./skills/c4-diagrams/SKILL.md) | C4 (software architecture model) diagrams in Markdown/Mermaid: System Context (L1), Container (L2), Component (L3), and Code (L4), plus System Landscape, Dynamic, and Deployment diagrams, with strict abstraction purity and legends. |
| `spanish-teaching` | [`skills/spanish-teaching/SKILL.md`](./skills/spanish-teaching/SKILL.md) | Direct, professional Rioplatense Spanish voice, slide/`ayudamemoria` separation, and Spanish prose bans for talks, classes, slides, and educational web guides. Load alongside `writing`. |
| `daily-notes-summary` | [`skills/daily-notes-summary/SKILL.md`](./skills/daily-notes-summary/SKILL.md) | Sourced Obsidian daily-note, meeting-transcript, and direct-report note summarization with safe, repeatable, non-destructive writes. |

[`skills/index.json`](./skills/index.json) exposes all four skills as an OpenCode V2 HTTP skill catalog. The first two, `writing` and `c4-diagrams`, plus both agents form the engineering-docs suite. `spanish-teaching` and `daily-notes-summary` are personal workflow skills; the catalog advertises all four, so a team that wants only the engineering-docs suite should copy those directories instead of subscribing to the catalog.

### Agents and global rules

| File | Purpose | Compatibility |
| :--- | :--- | :--- |
| [`agents/writer.md`](./agents/writer.md) | Four-pass writer and rewriter for standalone documents and ADRs. Edits only `.md`, `.mdx`, and `.txt`; shell limited to read-only `git`/`gh` inspection and the `writing` checker; may load only the `writing`, `c4-diagrams`, and `spanish-teaching` skills. | Markdown body works in any coding agent; YAML frontmatter uses OpenCode V2 format. |
| [`agents/explainer.md`](./agents/explainer.md) | Explainer for code and PRs, mental-model rebuilder for dense documents, and independent cold-reader auditor. Read-only by permission: no file edits, and shell limited to `git`/`gh` inspection and the `writing` checker. | Markdown body works in any coding agent; YAML frontmatter uses OpenCode V2 format. |
| [`AGENTS.snippet.md`](./AGENTS.snippet.md) | Global rules for quick replies and the `writer -> explainer` audit loop. | Cross-agent (`AGENTS.md`, `CLAUDE.md`, or system rules). |

## How the document workflow works

Instead of asking one agent to write or patch a document top-down in a single pass, high-stakes documents run through a two-agent author and cold-reader loop:

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 400}}}%%
flowchart TB
  W1["1. Writer: Pass 1–2<br/>Verify primary sources, classify reality vs unknowns,<br/>cut implementation clutter, lock prerequisite order"]
  W2["2. Writer: Pass 3–4<br/>Draft body first, summary last;<br/>run sequential and isolated-section self-audit"]
  E1["3. Explainer: Independent cold-reader audit<br/>Check claims against code/docs, prerequisite order,<br/>isolated-section readability, risks, and diagrams"]
  W3["4. Writer: Targeted revision<br/>Fix every finding across the full artifact"]
  DONE["5. Ready for human review"]

  W1 --> W2
  W2 --> E1
  E1 -- "Defects found" --> W3
  W3 --> DONE
  E1 -- "No blocking defects" --> DONE
```

Key principles enforced across `writing`, `writer`, and `explainer`:

- **Strict prerequisite order:** Never mention an option letter, component, or rule before establishing what it depends on.
- **Layered audience progression:** Mixed-audience proposals start with a plain-language summary (no code, env vars, or option codes) and move step by step into current architecture, proposed changes, alternatives, trade-offs, and dependencies.
- **Isolated reading:** Readers may not have seen the agent's conversation and may start in any section. Define unfamiliar terms on first use and add brief reminders where standalone sections rely on earlier terms.
- **Proof by failure mode:** When explaining why a rule or constraint matters, show what breaks if it is omitted.
- **Honest boundaries:** Keep current behavior, prototype behavior, proposals, and unknowns distinct; label where every snippet comes from (real code/data, test fixture, prototype, or illustrative sketch); state `"No mitigation is proposed"` instead of inventing fake mitigations.
- **Readable visuals:** Prefer small vertical flowcharts (`flowchart TB`) with plain labels—splitting Today and Proposed into separate 3–5 node diagrams—over wide multi-actor sequence diagrams. For full architecture maps, use `c4-diagrams`.

## Installation

### OpenCode

Install all skills and both agents globally (or copy only the skill folders you need):

```bash
git clone https://github.com/fsodano/writing-skills.git /tmp/writing-skills
mkdir -p ~/.config/opencode/skills ~/.config/opencode/agents
cp -R /tmp/writing-skills/skills/{writing,c4-diagrams,spanish-teaching,daily-notes-summary} ~/.config/opencode/skills/
cp /tmp/writing-skills/agents/writer.md /tmp/writing-skills/agents/explainer.md ~/.config/opencode/agents/
```

Or load the skills directly from GitHub via OpenCode's HTTP skill catalog in `~/.config/opencode/opencode.jsonc`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "skills": [
    "https://raw.githubusercontent.com/fsodano/writing-skills/main/skills/"
  ]
}
```

Then append the rules you want from [`AGENTS.snippet.md`](./AGENTS.snippet.md) to `~/.config/opencode/AGENTS.md`.

### Claude Code, Codex, and other agents

Every skill in `skills/` follows the standard `SKILL.md` layout and works directly in any tool that discovers skills:

```bash
git clone https://github.com/fsodano/writing-skills.git /tmp/writing-skills

# Cross-agent standard path (works in OpenCode, Codex, and other .agents-compatible tools)
mkdir -p ~/.agents/skills
cp -R /tmp/writing-skills/skills/{writing,c4-diagrams,spanish-teaching,daily-notes-summary} ~/.agents/skills/

# Claude Code
mkdir -p ~/.claude/skills
cp -R /tmp/writing-skills/skills/{writing,c4-diagrams,spanish-teaching,daily-notes-summary} ~/.claude/skills/
```

For `writer` and `explainer` outside OpenCode, use the generated Claude Code copies in [`dist/claude-code/agents/`](./dist/claude-code/agents/), or copy the Markdown body below the YAML frontmatter into your tool's custom subagent or prompt format. Claude Code has no permission blocks, so the copies carry a `tools` list and keep the `.md`-only and read-only limits in the prompt; that is prompt-level enforcement, not a sandbox. Add [`AGENTS.snippet.md`](./AGENTS.snippet.md) to your global `AGENTS.md` or `CLAUDE.md`.

## Customizing models

`agents/writer.md` and `agents/explainer.md` omit `model:` so they inherit your active session model. To pin a specific model in OpenCode, add a `model` line to the agent's YAML frontmatter:

```yaml
model: provider/model-id#variant
```

## Checks

The repository tests itself. The skills are plain Markdown; the checks need Python 3 and Node 24.

```sh
./check.sh            # regression tests and mechanical doc checks
./check.sh --render   # also render every Mermaid diagram
```

| Test | Proves |
| :--- | :--- |
| [`tests/ticket-comments/`](./tests/ticket-comments/README.md) | A rewritten ticket comment keeps identifiers, flags, conditions, and source-backed reasons, and does not invent a reason the notes do not give. |
| [`tests/adr/`](./tests/adr/README.md) | The checker passes a good ADR and flags every seeded mechanical defect in the [worked ADR pair](./tests/adr/README.md). Diffing the two files shows the pattern. |
| `tests/manifest/` | `skills/index.json` matches the skills on disk and lists every file a skill needs at runtime. |
| `tests/export/` | The committed Claude Code copies in `dist/claude-code/` match `agents/`. |
| `check-doc.py` | Every checked document (README, CONTRIBUTING, the agents, the eval and test READMEs) is free of broken anchors, unlinked ticket keys, snapshot dates, banned phrases, and unreadable diagrams. |
| [`tests/checker/`](./tests/checker/check.test.mjs) | Extended machine-writing phrases, significance clauses, and warning-only words are reported without flagging concrete prose or code blocks. |
| [`tests/evals/`](./tests/evals/evals.test.mjs) | The evaluation dataset has 48 unique tasks across 12 categories, its checks compile, and the deterministic scorer catches stale facts, forbidden claims, and word limits. |

The offline checks call no model, so they do not measure whether a draft is clear. [`evals/`](./evals/README.md) is a local, model-in-the-loop benchmark with 48 synthetic writing tasks and a blind pairwise judge. It requires an authenticated local `opencode` CLI and is not part of CI. Read its [limits](./evals/README.md#limits) before treating a score as proof, and read the limits sections in the [ticket-comments](./tests/ticket-comments/README.md) and [ADR](./tests/adr/README.md) READMEs.

## Contributing

[CONTRIBUTING.md](./CONTRIBUTING.md) covers the rule that every rule names a failure mode, how to add a check, and how to keep the catalog versions current.

## License

[MIT](./LICENSE)

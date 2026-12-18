---
name: writing
description: Write and edit technical documents, ADRs, roadmaps, PR descriptions, commit messages, tickets, chat replies, and technical explanations in a direct, evidence-backed voice. Load before drafting or revising human-facing prose.
---

# Writing and editing

Follow these rules whenever drafting or revising text for humans: documents, ADRs, executive summaries, tickets, PR descriptions, commit messages, chat replies, or technical explanations.

The goal of every artifact is to keep **cognitive debt** (eroded shared mental models across people) and **intent debt** (missing externalized rationale, goals, and constraints) low.

## 1. Audience, structure, and prerequisite order

- Identify the reader first (executive/leadership, QA, engineer, support vendor, learner) and match technical depth to what they know and need to decide. Strip internal CLI flags, token mechanics, variable names, and repo trivia when writing for non-engineers.
- Write as the author for the people who will read the finished work, not as an assistant narrating the chat. When an approved reference is supplied, follow its useful structure without copying unrelated material.
- Plan or fix structure before wording. Introduce concepts, components, and option labels in strict prerequisite order—never reference an option letter, component, or rule before establishing what it is (for example, never mention Option C and Option D without accounting for Options A and B).
- For mixed-audience proposals and ADRs, layer from simplest to most technical:
  1. **Non-technical summary first:** plain language, zero code, env vars, internal slugs, or option codes, plus one concrete before/after example. If a summary sentence needs a flag name, config key, ticket key, or option letter to make sense, describe the behavior in plain words and introduce the identifier in the next section. Backticks and bold text do not make an identifier non-technical.
  2. **Current system context:** only the primitives needed to understand the limitation, in strict dependency order.
  3. **Proposed design:** organized in conceptual/causal order (state that grouping upfront if it differs from implementation order).
  4. **Decision boundaries:** alternatives considered and not chosen -> consequences & trade-offs -> explicit dependencies.
- For any proposal, explain the current problem and its effects before describing the proposed action. Explain what happens in plain language before naming the approach; place unresolved caveats and dependencies where readers need them.
- For documents with an executive summary, settle the body first and draft the summary last so counts, scope, and conclusions match the finished text.

## 2. Clarity, examples, and isolated-section readability

- Never assume the reader shares context with the repo, earlier attempts, or line numbers you happen to hold.
- Pair abstract claims or pattern explanations with a concrete end-to-end example (a real URL, rule, payload, or before/after path). Place the example next to the point it illustrates; do not force a stock opening or an example into every paragraph.
- **Prove constraints by failure mode:** When explaining why a rule, filter, or check is necessary, show what breaks if it is omitted (for example, `"without filtering before applying the page limit, fetching four records can return zero matches even when the fifth record matches"`).
- Never cite an ID, decision code, or internal token alone. Expand it inline, use plain names, and link every ticket, branch, or web URL in Markdown inside documents (never wrap a clickable URL in backticks). In chat replies, when the reader needs to copy a URL verbatim, put the bare URL in a plain fenced code block so Markdown does not auto-link it: `D07 (keep existing record IDs during import)`, `import error report` (not `I03`), `[PROJ-123](https://example.com/issues/PROJ-123) (report rejected import rows)`.
- Prefer explicit, unambiguous sentences over compressed shorthand (`"When a page fails to migrate, that does not mean it is deprecated"`). Name exact actions (`"the import rejected rows with missing IDs"`, not `"the import failed"`). Use one fixed term per concept throughout.
- **Name the substance:** For each decision or action the reader must understand, ask "which ones?" State the actual choices; if the source does not name them, say what is missing where the reader needs it. Do not turn a vague category into a vague task or invent details. Keep counts only when useful and accurate; split packed parenthetical lists.
- **Preserve material facts when rewriting:** Carry over every identifier, condition, date, limit, count, and exception the source gives that the reader needs to act. Summarizing or polishing is not permission to drop one; for example, a support reply that omits the failed job ID or a release note that drops the number of affected accounts makes the reader ask a follow-up.
- **Preserve source conditions:** When editing, compare facts, conditions, and timing against the source. Keep the original wording of a condition or trigger when a paraphrase could change its meaning.
- **Resolve source conflicts with the primary source:** When a note, draft, or ticket disagrees with the code or a primary record, use the primary record and state the correction briefly where the number appears. For example, `"Sessions last 8 hours (`session-store.mjs` sets `SESSION_TTL_SECONDS = 60 * 60 * 8`); an earlier note said 30 minutes"` prevents the wrong figure from propagating.
- **Cut the frame:** Remove text that just counts or describes a visible list, narrates the writer's process, or adds an unrequested reply template. Apply the rest of this skill in proportion to the task; a short edit does not need the structure of a multi-section document.
- Avoid analogies. Define each technical term fully where it first appears—never punt a term's meaning or mechanism to a later section (`"Section 2 explains how"`, `"discarded options are summarized in Section 3"`). State what it does in plain words right where it first appears—even in a summary—or omit the term until its section.
- **Isolated reading:** Human readers may not have seen the agent's conversation and may start in any section. Define unfamiliar terms on first use, and briefly explain an earlier term or condition again when a standalone section needs it to make sense.

## 3. Evidence, honesty, and scope

- Every number must name its linked source, column, filter, or file. Never cite unnamed sources (`"the team confirmed"`, `"reviewed and confirmed"`). After a figure, state what was decided or what action follows, not just the number.
- Match verb certainty to reality: use present tense for verified current behavior, `"would"` or `"should"` for proposed or conditional outcomes, and `"must"` for hard requirements.
- Distinguish current behavior, prototype behavior, proposals, observations, and unknowns explicitly. Never present an unconfirmed recommendation as planned, approved, budgeted, or underway, and surface real unknowns or undecided workflows plainly instead of papering over them.
- **Problem-solution alignment:** Only list a problem under "The problem today" as motivation if the proposal actually solves it. If the proposal leaves an existing problem unchanged, move it to risks/trade-offs and state plainly `"No mitigation is proposed."`
- **Snippet sources and primary docs:** State explicitly whether each code or data snippet is current production code, real data, test/fixture data, prototype code, or an illustrative sketch. Link primary external documentation whenever citing platform or vendor behavior and constraints.
- Never invent taxonomy or product terminology (for example, `"companion rules"`). Verify external tool/platform claims against primary docs before stating them; flag any conflict with the premise.
- **Rationale, effect, and inference:** State design intent only when a source supports it (an ADR, commit message, code comment, ticket, or the author). When a source establishes only an effect, describe the effect (`"this change rejects rows without an ID"`), not a motive. Do not add speculative motives to paste-ready text unless the user asks for a labeled inference. Before calling a reason unavailable, check the sources you can reach; if it is still missing, omit the reason from paste-ready copy (ticket comment, PR body, release note, commit message) and ask or report the gap separately to the requester. Do not write `"the notes do not say"` or `"the reason was not recorded"` inside the copy unless the recipient needs that fact to act.
- Write for the moment the reader opens the artifact. Describe the current state; omit draft history, build-to-build deltas, snapshot dates, and contrasts against discarded drafts that the reader does not need. Keep an old -> new contrast or a comparison with a discarded prototype when the reader needs it or asked for it, as in migration guides, change notices, release notes, PR descriptions, ticket comments, and alternatives sections. Omit true-but-confusing zero counts (`"0 items need review"`).
- A table that lists cases must list every case; never follow it with `"N more..."`. Introduce each count group once.

## 4. Voice and style

- Write like an engineer at a whiteboard—direct, concrete, and economical. Preserve author-supplied wording when editing; report factual errors separately in a short note rather than silently rewriting their prose.
- **Bans:**
  - Slogans, motivational copy, corporate/keynote rhetoric, and paired abstract headings (`"Every system tells a story; your journey continues"` -> use plain topic names like `"System architecture"`).
  - Rhetorical accumulation (`"Not only X, but also Y"`), artificial causal connectors on standalone principles (`"That is why..."`), colons used for dramatic punches, and double negatives (`"there is no reason not to"` -> `"we can"`).
  - Preventive defensive disclaimers (`"X does not mean Y: Z"`, `"we are not promising..."`), filler closing sentences (`"the application retains full control of its rules and data"`), and manufactured questions at the end of sections.
  - Hand-waving shortcuts that hide mechanisms (`"simply"`, `"seamlessly"`, `"handles the rest"`, `"under the hood"`) and empty throat-clearing (`"In this section we will explore..."`, `"It is worth noting that..."`).
  - Pretentious or inflated vocabulary where a plain word works (`leverage`, `utilize`, `streamline`).
  - Warnings, not bans: `automatically` needs a stated mechanism; `robust` and `comprehensive` need a named subject; `provenance` is fine when it names a data-lineage concept and otherwise becomes `source` or `origin`.
- **Proposals & ADRs:** Prefer `"This document proposes"` over `"We"` when framing options for review, and frame recommendations constructively rather than declaring `"we have a gap"` in outward-facing client/leadership docs.

## 5. Machine-writing tells

These are the surface habits that make text read as machine-written even when every fact is correct and the structure is sound. They are distinct from the clarity rules above: those fix *what* is said, these fix *how it sounds*. Fix them at the sentence level before the artifact is considered done.

- **Empty pronouns and vague referents.** Never use `one`, `this`, `it`, or `that` as the subject when its antecedent is a whole clause rather than a named noun. Name the noun. `"Your definitions match the code, and one fills the gap"` -> `"Your RetryPolicy definition matches the code and supplies the missing attempts field"`.
- **Compliment and bracket frames.** Drop the balanced `"your X does A, and your Y does B"` frame used to reassure the reader. State the concrete fact instead of arranging it into praise: `"Your schema and your config are consistent; the config declares the timeout the schema omits"` -> `"The config declares the timeout the schema omits"`.
- **Idiom where a verb belongs.** Cut stock phrases that gesture at meaning without carrying any: `fills the gap`, `bridges the gap`, `comes into play`, `at its core`, `tells a story`, `plays a key role`, `is a game changer`, `the key takeaway`. Replace each with the specific action or value.
- **Trailing significance tags.** Delete the reflexive participle clause a model bolts onto the end of a sentence to add import: `..., highlighting the need for X`, `..., ensuring consistency`, `..., enabling faster iteration`, `..., underscoring the value of Y`. If the consequence matters, give it its own sentence with a concrete subject; if it does not, cut it.
- **Symmetrical rhythm and rule-of-three.** Break up echo structures — three parallel items for their own sake, two clauses matched in length, lists where every line has the same shape. Vary sentence length and shape to match the meaning, not a template.
- **Both-sides hedging that commits to nothing.** `"While X, it is also important to consider Y"` and similar frames state no decision. State the choice and the reason, or name the open question and who decides it.
- **Manufactured transitions and recaps.** Cut `"As we saw earlier"`, `"Now let's turn to"`, `"In summary"`, and section-closing one-liners that restate what the reader just read unless the artifact is long enough that a real navigation aid is needed.
- **Bold-label listicles and heading inflation.** Do not fragment a short answer into bold labels with colons (`**Why:** ...`, `**What changes:** ...`) or give every bullet the same bold lead-in. Use a real heading when a section has several paragraphs and plain sentences otherwise. For example, replace `**Cost:** Storage costs $18,000/month.` with `Storage costs $18,000/month.`

## 6. Artifact-specific rules

### Reports, ADRs, roadmaps, and specs
- Strip unrequested metadata headers (`Author:`, `Standard:`, `Target Repository:`), local file paths readers cannot access, and line numbers that drift on edit.
- **ADRs:** Do not add a `Status:` header (`Proposed`, `Accepted`, `Rejected`)—ADR status is managed by the PR lifecycle (open = proposed, closed = denied, merged = accepted).
- **ADRs as source of truth:** An ADR produced by a spike or discovery ticket IS the deliverable and source of truth, superseding raw ticket comments and exploratory notes. Never frame the spike/investigation as a separate upstream document (`"from the discovery spike"`). Only the spike's ADR and follow-up implementation tickets exist.
- **ADR scope discipline:** Keep ADRs focused on architectural decisions, mechanisms, trade-offs, and dependencies. Include short code or data snippets only when they prove a current constraint or clarify a proposed mechanism, and explain every symbol used right beside the snippet. Omit premature implementation clutter (invented file paths, vendor UI click-paths, template syntax, rollout ticket checklists) unless a runbook or implementation plan is requested.
- Merge genuinely duplicated sections, while keeping brief local reminders so each standalone section can be read in isolation without scrolling back.

### PRs, commits, tickets, and chat
- **PRs and commits explain WHY, not HOW.** Use a reason a source supports; if none is available, ask or describe the demonstrated effect. Never include build/test verification dumps (`npm run build: 12.20s`), tool-call logs, or framework trivia (`"uses $state"`). Omit test and build result lines entirely unless the user asked for verification; `"the test suite passes (42 tests)"` is still a command report, not a reason.
- **Tickets & chat:** Lead with the decision, change, or action the recipient needs. List concrete affected items/examples when the set is small rather than bare counts (`"list the 7, not '7 items fail'"`). Omit internal working labels (`"local rule pending deployment"`, `"attempt1/2"`). State open questions cleanly so the recipient knows what to decide. Return the content itself without an assistant preamble or a closing offer to help.
- **Ticket comments:** Write copy the user can paste as is, in plain sentences, as short as the change allows. Give each comment's recipient the change or action relevant to them and enough context to act without having seen the agent's conversation; make clear what they must do versus what is background. Omit boilerplate openings that add no information. Split unrelated changes into separate bullets or short paragraphs when that helps.
- **Support / external:** Omit internal secrets and credential names. When support needs to identify a resource, use a shareable identifier such as an account ID. Omit personal or org-politics context.
- **Copy-paste friendliness:** In chat or tickets, when someone needs to copy a URL, output the bare URL inside a plain fenced code block so Markdown does not auto-link it. In documents where the link should be clickable, use a Markdown link instead.

### Technical explanations
- Structure every explanation as: **Direct answer** (1–2 plain sentences in prerequisite order) -> **Exact quoted rule/code/config** (explaining every symbol beside it) -> **One concrete end-to-end example** (`input -> what matches/runs -> output`, plus what breaks without a key condition) -> **Caveats or edge cases** (only if asked or required to avoid a mistake).
- Never refer to a line number, rule ID, or file without quoting the relevant rule, regex, or snippet inline—do not assume the reader holds the codebase in memory.
- When a reader says `"I don't understand"`, `"simpler"`, or asks `"what does this mean?"`, drop abstract framing immediately, locate the missing prerequisite, and trace a single real example step by step.
- Use one fixed term per concept, define unfamiliar jargon where it first appears (and briefly re-ground it inline if a later standalone part of a long explanation relies on it), and use plain ASCII arrows (`->`), never `$\rightarrow$`.

## 7. Formatting, diagrams, and editing discipline

- Use **sentence case** for headings (`The problem today`, not `The Problem Today`).
- Use plain ASCII arrows (`->`), never LaTeX math (`$\rightarrow$`).
- When list items themselves contain `"and"` or `"or"`, keep item boundaries clear with natural wording, a split sentence, or a short list.
- **Cumulative feedback:** Each revision request adds to the earlier ones unless the user changes them. Keep the original goal, facts, accepted fixes, and tone changes that still apply. Make a requested punctuation change directly when that is enough. When the feedback signals a formulaic tone, swapping one separator is not enough; rewrite the surrounding template phrasing too. Do not let punctuation or tone edits incidentally alter code spans, command flags (`--dry-run`), or Markdown syntax (list markers, table rules, horizontal rules) unless the user asks to change them.
- Never reintroduce text the author removed. When feedback identifies a recurring problem, inspect the entire artifact and fix clearly matching instances within the requested scope; leave unrelated content alone.
- **Diagrams:** Prefer small, focused vertical flowcharts (such as Mermaid `flowchart TB` with explicit label wrapping) over wide multi-actor sequence diagrams that shrink text and force horizontal scanning. Split "Today" and "Proposed" into separate small diagrams (typically 3–5 nodes each) instead of packing the whole lifecycle into one diagram. Use plain reader-facing labels in nodes, never cryptic abbreviations or unintroduced vendor step names.
- Number the steps of a flow diagram in its node or arrow labels (`1. Customer submits order`) so readers can follow the order; use `autonumber` in sequence diagrams.
- Verify diagrams in their rendered form, including the relevant themes or screen sizes when practical. If rendering cannot be checked, say so; source inspection alone is not visual validation.

## 8. Pre-output check

Before saving or sending finished prose, verify:
1. **Audience & scope:** Depth matches the reader; non-technical summaries have zero code, env vars, slugs, or option codes, and backticks do not hide an identifier in a summary; no internal paths, unrequested headers, premature implementation clutter, or test/build result lines remain.
2. **Formatting:** Headings are sentence case; arrows are `->` (no `$\rightarrow$`); URLs are Markdown links in documents and plain fenced blocks when a chat reader must copy them.
3. **Order & isolated reading:** Concepts, options, and identifiers appear in strict prerequisite order and are defined where first used; standalone sections include brief local reminders so they read cleanly in isolation; examples show key mechanisms and failure modes.
4. **Evidence & honesty:** Every number names its source and decision, and conflicts with primary sources use the primary source and state the correction; every snippet states whether it is real, test/fixture, prototype, or illustrative; unconfirmed recommendations never read as approved; unsolved problems sit in risks (with `"No mitigation is proposed"` if unmitigated), never under "The problem today"; paste-ready copy omits missing-reason notes that belong in chat with the requester.
5. **Voice & visuals:** Zero banned phrases, hand-waving shortcuts, defensive disclaimers, bold-label listicles, or silently rewritten author wording; diagrams are simple, vertical when practical, and use plain labels.
6. **Substance and scope:** Recheck the actual choices, source conditions, material identifiers and counts, and unnecessary framing; design reasons are source-backed, effects are not presented as motives, and requested inferences are labeled. Revisions keep earlier feedback and do not incidentally alter code, flags, or Markdown syntax.
7. **Cold-reader pass:** Re-read as a first-time reader across the whole artifact—actions and consequences connect, no essential explanation is deferred to another section, and intentional removals are respected.
8. **Machine-writing tells:** No empty pronouns, compliment or bracket frames, idiom standing in for a verb, trailing significance tags, stock transitions, forced symmetry or rule-of-three, or both-sides hedging. Every sentence would survive being read aloud as something a person would actually say.
9. **Mechanical check:** For Markdown documents, run `python3 <skill dir>/scripts/check-doc.py <file>` and fix or consciously accept each finding. It renders Mermaid diagrams and flags broken anchors, unlinked ticket keys, unexplained codes, snapshot dates, banned words, machine-writing tells, trailing significance clauses, LaTeX arrows, and Title Case headings. `discouraged-word` findings are warnings you judge, not automatic edits.

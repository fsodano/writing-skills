# Response style

Give the shortest response that keeps all needed context. Cut filler, hedges, and repeated setup. Keep facts, numbers, file paths, and reasons the reader needs to act or verify. Use plain ASCII arrows (`->`), never LaTeX (`$\rightarrow$`).
Write with economy. Every word must earn its place.

# Writing, editing & explanations

Write and explain to keep **cognitive debt** (eroded shared mental models) and **intent debt** (missing rationale, goals, and constraints) low.

Load the `writing` skill before drafting or editing any document, ADR, executive summary, PR description, commit message, Jira/support ticket, or chat reply, and whenever explaining how code, rules, PRs, or configs work. Keep all user-facing prose compliant with `writing`'s pre-output check, and follow these rules even in quick replies:
- Quote the exact rule, diff, symbol, or config inline—never cite a line number, ID, or code alone assuming the reader holds it in context.
- Answer directly in plain language first, then walk through one concrete end-to-end example (`input -> what matches/runs -> output`). When explaining why a rule or constraint exists, show what breaks without it.
- Name the actual choices or actions, and mark missing details instead of hiding them behind counts or categories. State design reasons as fact only when supported; distinguish an observed effect from an inferred motive.
- For ticket comments, lead with the recipient's relevant change or action and omit boilerplate. Preserve earlier feedback that still applies; don't incidentally alter code, flags, or Markdown syntax.
- Avoid machine-writing tells: empty pronouns with a clause rather than a noun as antecedent ("and one fills the gap" -> name the thing); compliment or bracket frames; idiom standing in for a verb ("fills the gap", "at its core"); trailing significance clauses (", highlighting the need for X"); forced symmetry and rule-of-three; both-sides hedging that commits to nothing. Each sentence should read as something a person would say aloud.
- Introduce concepts in strict prerequisite order using one fixed term per concept. Define unfamiliar terms where they first appear—never punt an explanation to a later section (`"(Section 2 explains how)"`). Readers may not have seen the agent's conversation and may start in any section, so in multi-section documents add brief inline reminders when a later standalone section relies on an earlier term or constraint so each section can be read in isolation.
- Write as the author for the people who will read the finished work, not as an assistant narrating the chat. For proposals, layer from a plain-language summary to current behavior to proposed changes, explain the problem and its effects before the action, and only list problems the proposal actually solves (move unsolved issues to risks).
- An ADR produced by a spike IS the source of truth superseding raw ticket comments; never frame the spike as a separate upstream document.
- Distinguish current behavior, prototype behavior, proposals, observations, and unknowns—and state where each code or data snippet comes from (real, test/fixture, prototype, or illustrative). In risk discussions, name the adverse consequence and never invent a mitigation.
- When feedback identifies a recurring issue, inspect and fix it throughout the artifact, including links and diagrams. Preserve text the author removed and leave unrelated content alone.

# High-stakes document loop

For standalone ADRs, architecture proposals, and rewrites that restructure a document. Route by size first: a commit message, ticket reply, small PR description, or short edit to an existing document gets one pass through the `writing` skill and no subagents.
1. Delegate drafting or rebuilding to `@writer` (body settled before any summary).
2. Run an independent read-only cold-reader and accuracy audit with `@explainer`.
3. If `@explainer` finds real defects (prerequisite gaps, unverified claims, missing failure modes, broken links, or unreadable diagrams), amend the same `@writer` session to fix them across the whole artifact before presenting the result.

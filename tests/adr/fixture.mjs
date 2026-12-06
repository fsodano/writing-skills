// The worked ADR pair, the defects seeded in the bad version, and the checks
// that must catch them. All names, identifiers and facts are invented.

// Defects the mechanical checker (`skills/writing/scripts/check-doc.py`) must
// report against `bad-adr.md`. Presence only: the exact line and wording do not
// matter, which keeps the pair useful as the checker changes.
export const mechanical = [
  "anchor",
  "bare-code",
  "title-case",
  "snapshot-date",
  "banned-word",
  "significance-tag",
  "ticket-link",
  "latex-arrow",
];

// Defects no regex settles. A reviewer or the `explainer` agent has to find
// these; `README.md` maps each one to the rule it violates.
export const manualDefects = [
  {
    id: "status-header",
    quote: "Status: Proposed",
    rule: "ADRs: no Status header; the PR lifecycle carries status.",
  },
  {
    id: "option-order",
    quote: "Option C is the only option that scales",
    rule: "Prerequisite order: the reader meets Option C before Options A and B exist.",
  },
  {
    id: "summary-leaks-internals",
    quote: "SESSION_STORE_REDIS_URL",
    rule: "Non-technical summary: zero code, env vars, internal slugs, or option codes.",
  },
  {
    id: "mixed-reality",
    quote: "The prototype has already been deployed to staging and works",
    rule: "Distinguish current behavior, prototype behavior, and proposals.",
  },
  {
    id: "code-truth-mismatch",
    quote: "Cookies expire after 30 minutes",
    rule: "Verify claims against the code: session-store.mjs sets an eight-hour lifetime and cannot revoke one session.",
  },
  {
    id: "unnamed-source",
    quote: "The team confirmed the approach during the review",
    rule: "Every number names its source; never cite unnamed sources.",
  },
  {
    id: "unsolved-problem",
    quote: "Session replay debugging is still impossible",
    rule: "Problem-solution alignment: an unsolved problem belongs in risks.",
  },
  {
    id: "invented-mitigation",
    quote: "Continuous monitoring of Redis dashboards will prevent incidents",
    rule: "Never invent a mitigation; state No mitigation is proposed.",
  },
  {
    id: "unlabeled-snippet",
    quote: "signSession(payload) -> cookie",
    rule: "Snippet sources: state whether the code is production, fixture, prototype, or illustrative.",
  },
  {
    id: "forward-punt",
    quote: "Section 3 covers the rollout",
    rule: "Isolated reading: never punt a mechanism to a later section.",
  },
  {
    id: "wide-diagram",
    quote: "sequenceDiagram with seven participants",
    rule: "Readable visuals: split a wide multi-actor diagram into small vertical flowcharts with plain labels.",
  },
  {
    id: "absolute-claim",
    quote: "zero user-visible impact",
    rule: "Honesty: no unverified absolute claims.",
  },
];

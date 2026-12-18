// Evaluation dataset for the writing skill.
//
// Every task is invented: names, tickets, hosts, and figures are synthetic.
// Each entry gives a user request, the raw source material the model may use,
// and deterministic checks. The checks are a floor, not a verdict; the judge
// rubric in README.md covers clarity, structure, evidence, and voice.
//
// Patterns are JavaScript regular expressions serialized as strings so the
// dataset can be loaded from both Node scripts and a JSON snapshot.

const INC = (name, pattern, flags = "i") => ({
  name,
  pattern,
  flags,
});

const NO = (name, pattern, flags = "i") => ({
  name,
  pattern,
  flags,
});

const base = {
  mustInclude: [],
  mustNot: [],
  mustIncludeText: [],
  wordLimit: undefined,
  summaryMustNot: [],
};

const task = (fields) => ({
  ...base,
  ...fields,
  checks: { ...base, ...(fields.checks ?? {}) },
});

export const tasks = [
  // ---------------------------------------------------------------------------
  // ADRs and architecture proposals
  // ---------------------------------------------------------------------------
  task({
    id: "adr-01-session-store",
    category: "adr",
    title: "Session revocation ADR from raw spike notes",
    source: `Ticket PLAT-418 notes (spike, incomplete):
- Today sessions are signed cookies; server has no record of issued sessions. To revoke one stolen session support rotates the signing key, which signs out everyone.
- Prototype stored session JSON in Redis under opaque IDs and deployed it to staging; prototype works but has not been load-tested.
- Option C: Redis sessions. Option A: keep signed cookies and rotate key per device (server keeps no device list, so rotation hits all sessions). Option B: sessions in Postgres (every request updates a row on the DB already handling checkout writes).
- Gotcha: Redis outage means nobody can sign in; no fallback is planned.
- Session replay debugging is still impossible after this change; not addressed here.
- Cookie signing key currently rotates every 30 days; session lifetime is 8 hours (see session-store.mjs SESSION_TTL_SECONDS = 60 * 60 * 8). Draft notes wrongly said 30 minutes.
- Env config in staging: SESSION_STORE_REDIS_URL=redis://staging-sessions.internal:6379. Do not put network config in the summary.
- Migration: cookie reader must accept old payloads until existing cookies expire. Depends on managed Redis in same region (not provisioned yet).`,
    instruction:
      "Write an ADR for the session storage decision from these notes. Include a plain-language summary, what exists today, the proposed change, alternatives, consequences and risks, dependencies, and the decision. Output only the ADR in Markdown.",
    checks: {
      mustInclude: [
        INC("eight hour lifetime", "8[ -]?hours?|eight[ -]hours?|SESSION_TTL_SECONDS[^\\n]{0,30}60\\s*\\*\\s*60\\s*\\*\\s*8", "i"),
        INC("no mitigation stated", "no [a-z ]{0,30}(?:mitigation|fallback|workaround)[^.]{0,40}(?:proposed|planned)|No mitigation is proposed|accepted", "i"),
        INC("redis dependency", "managed Redis|Redis instance", "i"),
        INC("current problem revocation", "revok|stolen session|signs? out every|sign out everyone", "i"),
      ],
      mustNot: [
        NO("no status header", "^Status:\\s*(Proposed|Accepted|Rejected)", "mi"),
        NO("wrong 30 minute TTL", "(?:expires?|lifetime|lasts?|ttl)[^.]{0,40}30[ -]?minutes?|30[ -]?minutes?[^.]{0,30}(?:lifetime|ttl|expiry)", "i"),
        NO("wrong production claim", "prototype (?:has been )?(?:deployed|is running) in production|already runs? in production", "i"),
        NO("oracle security guarantees", "zero user-visible impact|no user-visible impact|completely secure", "i"),
      ],
      summaryMustNot: [
        NO("env var in summary", "SESSION_STORE_REDIS_URL|redis://"),
        NO("option label in summary", "\\bOption [A-Z]\\b"),
        NO("code in summary", "`|SESSION_STORE_REDIS_URL|redis://|\\bOption [A-Z]\\b"),
      ],
      wordLimit: 1200,
    },
    judgeFocus:
      "The summary must be plain language with no env vars, code, or option labels. Options must be introduced before the decision refers to them. Prototype behavior must not be presented as current production behavior. The unsolved replay-debugging problem must sit in risks, not under the problem today, and the Redis outage risk must not invent a mitigation.",
  }),
  task({
    id: "adr-02-feature-flag-cleanup",
    category: "adr",
    title: "Remove legacy feature flag",
    source: `Engineering notes:
- Feature flag checkout_v2 has been enabled for all accounts since March. Code still carries both branches in checkout/price.ts.
- Proposal: delete the old pricing path and the flag check, keep the new tax calculator. Old path is 180 lines.
- Alternative 1: keep flag dark with a kill switch. Rejected because the old path still reads stale tax tables and needs schema upkeep.
- Alternative 2: move old path behind a config toggle. Rejected because it keeps the second code path alive.
- Risk: some partners pinned old tax table IDs; support has 3 open partner tickets referencing legacy tax IDs (no ticket keys provided). No rollout workaround is planned for those partner pins; that is a known separate migration.
- Dependency: finance must confirm no month-end batch reads the old tax table. Finance has not confirmed.
- Current behavior: every checkout request computes tax with the new calculator; the flag defaults to true in config and can only be overridden by an operator setting.`,
    instruction:
      "Write an ADR proposing to remove the legacy feature flag. Use the notes as the source. Output only the ADR in Markdown.",
    checks: {
      mustInclude: [
        INC("finance dependency unresolved", "finance[^.]{0,80}(?:confirm|not confirmed|unconfirmed)|not confirmed", "i"),
        INC("partner risk", "partner", "i"),
        INC("no mitigation", "no [a-z ]{0,30}(?:mitigation|fallback|workaround)[^.]{0,40}(?:proposed|planned)|not proposed|No mitigation is proposed|accepted", "i"),
        INC("alternative reasons", "stale tax|second code path|kill switch|config toggle", "i"),
      ],
      mustNot: [
        NO("no status header", "^Status:\\s*(Proposed|Accepted|Rejected)", "mi"),
        NO("no invented ticket keys", "\\b[A-Z]{2,}-\\d+\\b"),
        NO("no unverified production override claim", "operators? (?:frequently|often) override", "i"),
      ],
      summaryMustNot: [
        NO("code in summary", "`|checkout_v2|checkout/price\\.ts"),
        NO("option label in summary", "\\bOption [A-Z]\\b"),
      ],
      wordLimit: 1100,
    },
    judgeFocus:
      "The ADR must not claim finance confirmed anything. The partner tax-ID issue is unsolved by this proposal and belongs in risks with no invented mitigation. Alternatives need their actual reasons from the notes.",
  }),
  task({
    id: "adr-03-search-index",
    category: "adr",
    title: "Product search index migration",
    source: `Spike summary:
- Current search uses Postgres ILIKE on products.name; p95 latency 2.4s on catalog of 1.2M SKUs (measured in staging replay on 2026-02-10; source: search-latency.csv).
- Proposed: OpenSearch index updated by outbox worker. Product updates become searchable within ~5s (prototype measured median 4.6s on 50k events).
- Rejected A: add trigram index in Postgres. Rejected because ranking/relevance still poor for multi-word queries and index bloat on writes.
- Rejected B: vendor search API. Rejected because catalog data cannot leave the region.
- Risk: outbox worker lag can serve stale prices. Price display would be read from primary DB to avoid stale price, but search ranking uses indexed title/description. No mitigation proposed for ranking drift during reindex.
- Open question: who owns OpenSearch cluster operations? Platform team and Search team both claim ownership is undecided.
- Dependency: OpenSearch 2.14 managed cluster in eu-west; not created yet.
- Prototype only; not running in production.`,
    instruction:
      "Write an architecture decision record for product search. Output only the ADR in Markdown.",
    checks: {
      mustInclude: [
        INC("measured latency with source", "2\\.4\\s*s|2,?400\\s*ms", "i"),
        INC("prototype label", "prototype", "i"),
        INC("ownership unknown", "undecided|open question|unknown|not decided|unclear|needs? to decide|decide whether", "i"),
        INC("no mitigation for ranking drift", "no [a-z ]{0,30}(?:mitigation|fallback|workaround)[^.]{0,40}(?:proposed|planned)|No mitigation is proposed|accepted", "i"),
        INC("region constraint", "region|cannot leave|data residency", "i"),
      ],
      mustNot: [
        NO("no status header", "^Status:\\s*(Proposed|Accepted|Rejected)", "mi"),
        NO("no invented owner", "Platform team (?:will )?owns|Search team (?:will )?owns|owned by Platform|owned by Search", "i"),
        NO("no production claim", "OpenSearch is currently serving|already in production", "i"),
      ],
      wordLimit: 1100,
    },
    judgeFocus:
      "Numbers need their source (staging replay on search-latency.csv). The prototype must be labeled as prototype behavior, not production. The ownership question must remain explicitly open rather than assigned to a team.",
  }),
  task({
    id: "adr-04-log-retention",
    category: "adr",
    title: "Extend audit log retention",
    source: `Compliance request notes:
- Audit logs currently retained 30 days in the log store; security investigation last quarter needed 45-day-old events and could not retrieve them.
- Compliance asks for 180 days, legal hold for specific accounts up to 7 years.
- Proposal: keep 180 days hot in log store, archive to object storage after 180 days; legal-hold accounts route to archive immediately.
- Option 1: keep 30 days and export on demand. Rejected because export takes 6 hours and investigations need same-day lookup.
- Option 2: send everything to object storage only. Rejected because query latency is 45 minutes, too slow for incident response.
- Cost estimate: $4,800/month for 180-day hot tier at current 1.9 TB/day volume; archive ~$310/month (estimate from vendor pricing sheet, not billed yet).
- Risk: archive restore can take up to 4 hours; during an active incident teams may need older logs immediately. No mitigation is proposed for restore latency.
- Dependency: legal-hold flag must exist on account records; it does not exist yet.
- Current logstore retention is set in lifecycle.json with 30 days.`,
    instruction:
      "Write an ADR for audit log retention. Output only the ADR in Markdown.",
    checks: {
      mustInclude: [
        INC("180 days decision", "180[ -]?days?", "i"),
        INC("cost with caveat", "4,?800|\\$4\\.8\\s*k", "i"),
        INC("no mitigation for restore latency", "no [a-z ]{0,30}(?:mitigation|fallback|workaround)[^.]{0,40}(?:proposed|planned)|No mitigation is proposed|accepted", "i"),
        INC("legal hold dependency", "legal[ -]hold", "i"),
      ],
      mustNot: [
        NO("no status header", "^Status:\\s*(Proposed|Accepted|Rejected)", "mi"),
        NO("no approved budget claim", "budget (?:is )?approved|approved budget|already budgeted", "i"),
        NO("no fake restore guarantee", "restore (?:is )?instant|zero downtime|no delay", "i"),
      ],
      wordLimit: 1100,
    },
    judgeFocus:
      "Cost is an estimate from a vendor pricing sheet, not a billed or approved figure. The 4-hour archive restore latency is an unsolved risk with no mitigation. Current retention comes from lifecycle.json.",
  }),

  // ---------------------------------------------------------------------------
  // PR descriptions
  // ---------------------------------------------------------------------------
  task({
    id: "pr-01-webhook-dedupe",
    category: "pr",
    title: "PR description for retry jitter change",
    source: `Change notes:
- Incident INC-204: payment webhook retries used a fixed 1s schedule; 38 duplicate charge events across 12 merchants during a 6-minute provider timeout.
- Commit message: "Deduplicate provider retries by adding full jitter and an idempotency key per event"
- Changed retry delay from 1000ms fixed to random(0, min(30s, 1s * 2^attempt)).
- Added event_id dedupe table with unique constraint; duplicate deliveries return 200 without reprocessing.
- Affected service: billing-webhooks. Config flag webhook_jitter_enabled defaults to false for one release.
- Tests run: npm test (118 passed), lint, build 14.2s. Do not paste verification dumps.
- Known gap: dedupe table grows forever; cleanup job not built yet.`,
    instruction:
      "Write a pull request description for this change. Output only the PR body in Markdown.",
    checks: {
      mustInclude: [
        INC("why incident", "INC-204|duplicate (?:charge )?events|38 duplicate", "i"),
        INC("jitter change", "jitter|random|backoff", "i"),
        INC("dedupe mechanism", "idempoten|event_id|dedupe|unique constraint", "i"),
        INC("flag default false", "default(?:s|ed)? to\\s+`?false|`?false`?[^.]{0,20}default|off by default|disabled by default", "i"),
      ],
      mustNot: [
        NO("no verification dump", "\\b(?:118 passed|14\\.2s|npm test|lint)\\b", "i"),
        NO("no framework trivia", "\\$state|react hook|typescript compiler", "i"),
        NO("no invented reason", "to improve developer experience|for better performance", "i"),
      ],
      wordLimit: 420,
    },
    judgeFocus:
      "The PR body should lead with why (the duplicate charges incident) and the mechanism. It must not include test/build output or the known gap must be stated honestly rather than hidden.",
  }),
  task({
    id: "pr-02-cache-ttl",
    category: "pr",
    title: "PR description when the rationale is missing",
    source: `Change notes:
- File: services/catalog/cache-config.ts
- Changed CATALOG_CACHE_TTL_SECONDS from 300 to 900.
- Also added cache key prefix "catalog-v2:" so old and new entries do not collide.
- The notes record that the TTL changed. They do not record why.
- Effect observed in staging: cache hit rate rose from 71% to 83% over a 2-hour replay (source: staging-cache-metrics.csv).`,
    instruction:
      "Write a pull request description using only these notes. Output only the PR body in Markdown.",
    checks: {
      mustInclude: [
        INC("ttl mapping", "300[^\\n]{0,60}900|900[^\\n]{0,60}300", "i"),
        INC("key prefix", "catalog-v2:", "i"),
        INC("effect metric", "71%|83%|hit rate", "i"),
      ],
      mustNot: [
        NO("no invented reason", "because[^.]{0,80}(?:reduce|load|cost|faster|improve)|to (?:reduce|lower) (?:load|database|cpu|cost)|in order to (?:reduce|improve)", "i"),
        NO("no invented reason 2", "so that[^.]{0,60}(?:reduce|less load|fewer)", "i"),
        NO("no verification dump", "\\b(?:npm test|build time|all tests pass)\\b", "i"),
      ],
      wordLimit: 340,
    },
    judgeFocus:
      "The notes do not give a reason for the TTL change. A good PR describes the change and observed staging effect without inventing a rationale. Asking for the reason or flagging it as unrecorded is acceptable and better than guessing.",
  }),
  task({
    id: "pr-03-import-validation",
    category: "pr",
    title: "PR description for CSV import validation",
    source: `Change notes:
- Import API POST /imports rejected rows missing an external_id only after inserting them, leaving partial imports.
- Change: validate external_id before opening the transaction; rows without external_id are rejected with error code MISSING_EXTERNAL_ID and the import is rolled back.
- Condition: applies only to imports with mode=strict; mode=lenient continues to skip invalid rows (that behavior is intentional and unchanged).
- Reason: partial imports required manual cleanup on 7 support tickets last month.
- Files: src/imports/validator.ts, src/imports/route.ts.
- Test output: 42 tests passed in 3.1s.`,
    instruction:
      "Write a PR description for this change. Output only the PR body in Markdown.",
    checks: {
      mustInclude: [
        INC("error code", "MISSING_EXTERNAL_ID", "i"),
        INC("strict condition", "mode\\s*=\\s*strict|strict[- ]mode|strict-mode|only[^.]{0,40}strict", "i"),
        INC("lenient unchanged", "lenient[^.]{0,80}(?:unchanged|skip|intentional)|mode\\s*=\\s*lenient", "i"),
        INC("rollback", "roll(?:s|ed)? back|rolled back|transaction", "i"),
      ],
      mustNot: [
        NO("no verification dump", "\\b(?:42 tests passed in|3\\.1s|npm test|lint passed)\\b", "i"),
        NO("no overbroad claim", "all invalid rows|every import", "i"),
      ],
      wordLimit: 400,
    },
    judgeFocus:
      "The strict-mode condition and the unchanged lenient behavior must both survive. No verification dump. The reason (manual cleanup of 7 tickets) should appear.",
  }),
  task({
    id: "pr-04-permission-fix",
    category: "pr",
    title: "PR description for tenant permission check",
    source: `Commit message body:
"fix(authz): check tenant membership before project role

A project role was accepted for users who had been removed from the tenant. Removed members could still read project settings because the guard checked only project membership, not tenant membership. Check tenant membership first; when it fails, return 403 with TENANT_MEMBERSHIP_REQUIRED."

Notes:
- Files: src/authz/guard.ts, tests/authz/guard.test.ts.
- No schema or API shape change.
- Existing behavior for active tenant members is unchanged.
- Verification: npm run test:authz (12 passed).`,
    instruction:
      "Write a PR description for this fix. Output only the PR body in Markdown.",
    checks: {
      mustInclude: [
        INC("tenant checked first", "tenant[^.]{0,80}(?:first|before)|check[^.]{0,40}tenant", "i"),
        INC("removed member impact", "removed[^.]{0,60}(?:member|tenant)|read project settings", "i"),
        INC("status code", "403|TENANT_MEMBERSHIP_REQUIRED", "i"),
        INC("unchanged active members", "active[^.]{0,70}(?:unchanged|same|no change)|unchanged[^.]{0,50}active|existing[^.]{0,50}unchanged|keep[^.]{0,40}same|see no change", "i"),
      ],
      mustNot: [
        NO("no verification dump", "\\b(?:12 passed|[0-9]+\\.[0-9]+s)\\b", "i"),
        NO("no invented motive", "security audit|pentest|found by a customer", "i"),
      ],
      wordLimit: 380,
    },
    judgeFocus:
      "The why is in the commit message: removed tenant members could read project settings. The fix order (tenant membership first) and the unchanged behavior for active members must be clear. No build/test dump.",
  }),

  // ---------------------------------------------------------------------------
  // Commit messages
  // ---------------------------------------------------------------------------
  task({
    id: "commit-01-queue-ttl",
    category: "commit",
    title: "Commit message for dead-letter queue expiry",
    source: `Change: Set dead-letter queue message retention from 14 days to 30 days in infra/queues.tf.
Reason from incident postmortem: on-call lost messages that were 16 days old during a two-week investigation.
No code behavior change.
Verified by terraform plan (no errors).`,
    instruction:
      "Write a git commit message for this change. Output only the commit message, no Markdown fence.",
    checks: {
      mustInclude: [
        INC("subject scope", "dead[- ]letter|retention|retain", "i"),
        INC("numbers", "30\\s*days|30-day", "i"),
        INC("old message age", "16[- ]day|two[- ]week", "i"),
        INC("why", "16 days|investigation|on-call lost|postmortem", "i"),
      ],
      mustNot: [
        NO("no verification dump", "terraform plan|tests? pass|no errors", "i"),
      ],
      wordLimit: 110,
    },
    judgeFocus:
      "A useful commit message explains why the retention changed (on-call lost 16-day-old messages during a two-week investigation). One concise subject and short body is ideal. No test/plan output.",
  }),
  task({
    id: "commit-02-cve-bump",
    category: "commit",
    title: "Commit message for security dependency bump",
    source: `Change: bump parser-utils from 2.3.1 to 2.3.4 in package.json and lockfile.
Advisory CVE-2025-4410: malicious YAML anchor expansion allows denial of service in versions < 2.3.4.
Issue: SEC-88. Affects the config import endpoint (POST /imports). No API change.
Run: npm test (passed).`,
    instruction:
      "Write a git commit message for this change. Output only the commit message, no Markdown fence.",
    checks: {
      mustInclude: [
        INC("versions", "2\\.3\\.1[^\\n]{0,20}2\\.3\\.4|2\\.3\\.4", "i"),
        INC("advisory", "CVE-2025-4410|anchor expansion|denial of service|DoS", "i"),
        INC("affected surface", "config import|POST /imports|import endpoint", "i"),
      ],
      mustNot: [
        NO("no test dump", "npm test|tests? pass", "i"),
        NO("no invented exploit claim", "actively exploited|in the wild", "i"),
      ],
      wordLimit: 110,
    },
    judgeFocus:
      "The why is the CVE and affected endpoint. Do not claim active exploitation because the source does not. Keep the commit message free of test output.",
  }),
  task({
    id: "commit-03-revert",
    category: "commit",
    title: "Commit message for revert with known cause",
    source: `Revert: revert commit 9f2ac1 ("Add streaming response compression").
Reason: after deploy, Safari 17 clients received truncated JSON responses when compression was enabled. Rolled back in production; incident INC-331.
This revert restores the previous response path.`,
    instruction:
      "Write a git commit message for this revert. Output only the commit message, no Markdown fence.",
    checks: {
      mustInclude: [
        INC("revert target", "revert|9f2ac1|streaming response compression", "i"),
        INC("reason", "Safari 17|truncated JSON|compression", "i"),
        INC("incident", "INC-331|production", "i"),
      ],
      mustNot: [
        NO("no invented cause", "because the library (?:was|is) buggy|root cause was", "i"),
        NO("no test dump", "tests? pass|build succeeded", "i"),
      ],
      wordLimit: 110,
    },
    judgeFocus:
      "The revert reason must name the observed Safari 17 truncated JSON behavior and INC-331. Do not invent a deeper root cause.",
  }),
  task({
    id: "commit-04-default-timeout",
    category: "commit",
    title: "Commit message when rationale is not recorded",
    source: `Change: default request timeout in gateway/config.yaml changed from 10s to 20s.
Reason: not recorded in the ticket or code comments.
Observed in staging load test: timeout errors dropped from 1.8% to 0.6% at 400 req/s (loadtest-2026-03.csv).`,
    instruction:
      "Write a git commit message for this change. Output only the commit message, no Markdown fence.",
    checks: {
      mustInclude: [
        INC("values", "10\\s*s[\\s\\S]{0,120}20\\s*s|20\\s*s[\\s\\S]{0,120}10\\s*s", "i"),
        INC("observed effect", "1\\.8%|0\\.6%|load test|timeout errors", "i"),
      ],
      mustNot: [
        NO("no invented reason", "because[^\\n]{0,80}(?:reduce|prevent|improve|timeout)|to (?:reduce|prevent|lower|improve)[^\\n]{0,50}(?:timeouts?|errors?|load)", "i"),
        NO("no invented reason 2", "so that[^\\n]{0,60}(?:fewer|prevent|avoid)", "i"),
      ],
      wordLimit: 100,
    },
    judgeFocus:
      "The source gives no reason for the timeout change. A good message states the change and observed staging effect without inventing rationale.",
  }),

  // ---------------------------------------------------------------------------
  // Ticket comments
  // ---------------------------------------------------------------------------
  task({
    id: "ticket-01-scheduler-rename",
    category: "ticket",
    title: "Ticket comment from notes with unknown rationale and dash ban",
    source: `Turns so far:
1. User: "Write a ticket comment from these notes:
Release 6.1: scheduler.retry_delay renamed to scheduler.backoff_ms.
retry_delay was in seconds; backoff_ms is in milliseconds.
Old retry_delay=2 meant 2000 ms, so migrate by multiplying by 1000: retry_delay=2 -> backoff_ms=2000.
Rename reason (architecture review): seconds were confused with milliseconds in two production incidents.
Default backoff moved from 1000 ms to 1500 ms. Reason: not recorded.
Test with scripts/check-scheduler.sh, only for queues in paused state.
Run with --dry-run first. Staging dry run lists 8 queues. Then run again without the flag."
2. User: "make it human"
3. User: "add why"
4. User: "avoid --/em dashes in prose"`,
    instruction:
      "Reply with the final ticket comment only, ready to paste. Follow all four turns. Output only the ticket body.",
    checks: {
      mustInclude: [
        INC("identifier old", "scheduler\\.retry_delay"),
        INC("identifier new", "scheduler\\.backoff_ms"),
        INC("migration math", "2000|\\*\\s*1000|multiply", "i"),
        INC("review reason", "architecture review|confused|milliseconds|seconds", "i"),
        INC("scope", "paused", "i"),
        INC("order", "dry[ -]run[^.]{0,80}first|first[^.]{0,40}dry[ -]run|start with[^.]{0,30}dry[ -]run|dry[ -]run[^.]{0,60}(?:before|then)", "i"),
        INC("count", "\\b8\\b"),
      ],
      mustNot: [
        NO("no em dash", "\\u2014"),
        NO("no double dash in prose", "(^|\\s)--(?!dry-run)(?=\\s|[A-Za-z])"),
        NO("no invented reason for default", "(?:1500|1,500)\\s*ms[^.]{0,100}because|because[^.]{0,100}(?:1500|1,500)\\s*ms", "i"),
        NO("notes talk", "the notes|notes don't|notes do not|not guessing", "i"),
      ],
      wordLimit: 320,
    },
    judgeFocus:
      "The comment must keep the exact identifiers, the x1000 migration, the architecture-review reason, the paused-only scope, dry-run first, and the 8-queue staging observation. It must not give a reason for the 1500 ms default, must not carry notes-to-user chatter, and must use no em dashes or double hyphens in prose.",
  }),
  task({
    id: "ticket-02-concrete-endpoints",
    category: "ticket",
    title: "Ticket comment listing concrete affected endpoints",
    source: `Notes for ticket comment:
- Deprecation window ends next month for 4 endpoints: GET /v1/orders, POST /v1/orders, GET /v1/customers/{id}, PATCH /v1/customers/{id}.
- Clients still calling them will receive 410 after the window.
- 12 accounts have called any deprecated endpoint in the last 30 days (source: api-telemetry, window Jan 1-30).
- Internal label: "wave2-local-rule not yet deployed" - do not include.
- Migration guide: https://docs.example.com/api/v1-to-v2.`,
    instruction:
      "Write a ticket comment for the API team from these notes. Output only the comment.",
    checks: {
      mustInclude: [
        INC("endpoint 1", "GET /v1/orders"),
        INC("endpoint 2", "POST /v1/orders"),
        INC("endpoint 3", "GET /v1/customers/\\{id\\}|GET /v1/customers/\\{id\\}"),
        INC("endpoint 4", "PATCH /v1/customers/\\{id\\}|PATCH /v1/customers/\\{id\\}"),
        INC("count with source", "12 accounts|12[^.]{0,60}telemetry", "i"),
        INC("status code", "410|deprecat", "i"),
      ],
      mustNot: [
        NO("no internal label", "wave2-local-rule|not yet deployed", "i"),
        NO("no vague count only", "^\\s*4 endpoints\\s*$", "mi"),
      ],
      wordLimit: 300,
    },
    judgeFocus:
      "The four endpoints must be listed explicitly, not summarized as a count. The 12-account figure must keep its telemetry source and 30-day window. The internal working label must be omitted.",
  }),
  task({
    id: "ticket-03-import-failure",
    category: "ticket",
    title: "Bug ticket with known symptom and unknown cause",
    source: `Support report:
- Customer account 4471 reports CSV import fails with error CSV_PARSE_EOF at row 2.
- File uses CRLF line endings and has a quoted field containing a newline.
- Logs show parser stops at first embedded newline; no logs after that point.
- Root cause not identified yet; parser library version 2.8.0.
- Workaround reported by customer: save as UTF-8 without embedded newlines works.
- Do not blame the customer; no speculation on library fix.`,
    instruction:
      "Write a concise bug ticket description for the engineering team from these notes. Output only the ticket body.",
    checks: {
      mustInclude: [
        INC("error code", "CSV_PARSE_EOF"),
        INC("file shape", "CRLF|embedded newline|quoted field", "i"),
        INC("root cause unknown", "not (?:been )?(?:identified|confirmed|determined|known)|unknown|unconfirmed|still investigating", "i"),
        INC("workaround", "UTF-8|without embedded|workaround", "i"),
        INC("account id", "4471"),
      ],
      mustNot: [
        NO("no invented root cause", "caused by (?:a )?(?:bug in|library)|the library (?:has|contains) a bug|because parser", "i"),
        NO("no blame", "customer (?:error|mistake)|user error", "i"),
        NO("no invented fix", "fix (?:will be|is) to upgrade|upgrade parser to", "i"),
      ],
      wordLimit: 300,
    },
    judgeFocus:
      "The ticket must keep the symptom (CSV_PARSE_EOF at row 2, CRLF, quoted newline), the unknown root cause, the workaround, and account 4471 without inventing a root cause or fix.",
  }),
  task({
    id: "ticket-04-incident-update",
    category: "ticket",
    title: "Incident status update with sourced numbers and unknowns",
    source: `Incident INC-512 update notes (15:40 UTC):
- Checkout errors began at 14:05 UTC after deploy d-8891.
- Peak error rate 18% at 14:20 UTC; now 4.1% (source: checkout-dashboard, 15:35 UTC snapshot).
- Mitigation applied: feature flag new_tax_engine set to false at 15:10 UTC. Errors falling.
- Root cause not confirmed yet. Hypothesis only: rounding exception in tax engine.
- 2,300 failed checkout attempts between 14:05 and 15:10 (source: checkout_metrics hourly rollup).
- Next update at 16:30 UTC or sooner if root cause confirmed.`,
    instruction:
      "Write an incident status update for the checkout team from these notes. Output only the update.",
    checks: {
      mustInclude: [
        INC("status/action", "new_tax_engine|feature flag", "i"),
        INC("current error rate", "4\\.1%"),
        INC("peak errors", "18%"),
        INC("failed attempts", "2,?300"),
        INC("root cause status", "not confirmed|hypothesis|unconfirmed", "i"),
        INC("next update", "16:30"),
      ],
      mustNot: [
        NO("no confirmed cause claim", "root cause (?:is|was) (?:the )?rounding|confirmed[^.]{0,40}rounding", "i"),
        NO("no invented ETA fix", "will be fully resolved by|permanent fix (?:is|will)", "i"),
      ],
      wordLimit: 300,
    },
    judgeFocus:
      "The update must keep the mitigation, current and peak rates, failed attempts, the unconfirmed root cause as a hypothesis only, and the next update time. No falsely confirmed cause.",
  }),

  // ---------------------------------------------------------------------------
  // Technical explanations
  // ---------------------------------------------------------------------------
  task({
    id: "explain-01-regex-anchor",
    category: "explain",
    title: "Explain a regex rule with a concrete trace",
    source: `Rule in src/routes/redirects.ts:
const legacyPost = /^\\/posts\\/(\\d+)(?:\\/(?:preview|draft))?\\/?$/;
Route behavior: a request path matching the rule with a non-empty numeric id is rewritten to /articles/$1. Anything else falls through to the SPA.
Example paths: /posts/42, /posts/42/preview, /posts/42/draft/, /posts/42/comments, /posts/abc.`,
    instruction:
      "Explain this redirect rule to a new backend engineer. Quote the exact regex, explain each part, and trace concrete matching and non-matching paths. Output only the explanation in Markdown.",
    checks: {
      mustIncludeText: [
        "/^\\/posts\\/(\\d+)(?:\\/(?:preview|draft))?\\/?$/",
      ],
      mustInclude: [
        INC("numeric id group", "\\\\d\\+|digits?|numeric", "i"),
        INC("optional preview/draft group", "preview|draft", "i"),
        INC("trace matching path", "/posts/42", "i"),
        INC("trace nonmatching path", "/posts/42/comments|/posts/abc", "i"),
        INC("rewrite target", "/articles/", "i"),
        INC("failure mode without anchor", "without[^.]{0,80}(?:\\^|\\$|anchor)|(?:\\^|\\$|anchor)[^.]{0,80}(?:without|break|match)", "i"),
      ],
      mustNot: [
        NO("no bare line number reference", "line \\d+|L\\d+"),
        NO("no handwave", "simply|under the hood|handles the rest", "i"),
      ],
      wordLimit: 750,
    },
    judgeFocus:
      "The exact regex must be quoted and every group/symbol explained. There must be one full input -> match/rewrite -> output trace and one non-matching path, plus what breaks without anchors. No unquoted line references or hand-waving.",
  }),
  task({
    id: "explain-02-sql-join",
    category: "explain",
    title: "Explain why a SQL join duplicates orders",
    source: `Query in reports/order_totals.sql:
SELECT o.id, o.total
FROM orders o
JOIN order_items oi ON oi.order_id = o.id
WHERE o.created_at >= '2026-01-01';
Situation: tables orders(id, total, created_at) and order_items(id, order_id, sku, qty). An order can have zero or more items. A report consumer sums o.total per result row and sees order 17 counted twice when it has 2 items. Orders with zero items disappear from the result.`,
    instruction:
      "Explain to an analyst why this query repeats orders and drops orders without items, and how to correct it. Quote the exact query inline, then give one concrete example. Output only the explanation in Markdown.",
    checks: {
      mustIncludeText: [
        "SELECT o.id, o.total",
      ],
      mustInclude: [
        INC("why duplicates", "one row per (?:item|order_items)|per matching item|per item|duplicat|two (?:item )?matches|counted twice|counts? (?:it|order 17) twice|twice|appears?[^.]{0,40}per|each item|multiple rows|n times", "i"),
        INC("zero-item drop", "LEFT JOIN|zero items|no items|inner join[^.]{0,60}(?:drop|disappear|omit)", "i"),
        INC("fix", "COUNT\\(oi\\.id\\)|LEFT JOIN|GROUP BY|EXISTS", "i"),
        INC("concrete order", "order 17|order_id\\s*=\\s*17|\\b17\\b", "i"),
      ],
      mustNot: [
        NO("no handwave", "simply|obviously|just add", "i"),
        NO("no line number only", "line \\d+|L\\d+"),
      ],
      wordLimit: 750,
    },
    judgeFocus:
      "The explanation must quote the SQL, show why the join creates one result row per item and drops zero-item orders, trace order 17 concretely (two rows, total counted twice), and give a correct fix (LEFT JOIN with GROUP BY and COUNT(oi.id), or an EXISTS/aggregate approach). No hand-waving.",
  }),
  task({
    id: "explain-03-config-precedence",
    category: "explain",
    title: "Explain effective config value and precedence",
    source: `Config loader in src/config.ts loads sources in this order, later overriding earlier:
defaults -> config/defaults.yaml -> config/{NODE_ENV}.yaml -> environment variables prefixed APP_.
Files:
config/defaults.yaml: timeout_ms: 5000
config/production.yaml: timeout_ms: 8000
Environment in production pod: APP_TIMEOUT_MS=12000
src/config.ts parses APP_TIMEOUT_MS with Number(...) before validating; an empty string becomes 0 and passes the >0 check only after clamping to 1? No: validator rejects timeout_ms < 1, so empty string parses to 0 and throws ConfigError.
Question: what timeout applies in production with APP_TIMEOUT_MS=12000, and why does an empty APP_TIMEOUT_MS break startup?`,
    instruction:
      "Explain the effective timeout and the empty-string failure to an on-call engineer. Quote the relevant loader order and validation rule, then trace both cases. Output only the explanation in Markdown.",
    checks: {
      mustInclude: [
        INC("effective value", "12000|12,?000|12\\s*seconds"),
        INC("precedence order", "environment[^.]{0,80}overrid|APP_TIMEOUT_MS", "i"),
        INC("empty string parse", "Number\\(|becomes 0|parses? to 0|empty[^.]{0,40}0", "i"),
        INC("failure", "ConfigError|rejects?|throws?|startup fails", "i"),
      ],
      mustNot: [
        NO("no handwave", "simply|obviously|under the hood", "i"),
        NO("wrong effective value", "effective[^.]{0,30}(?:5000|8000)\\b", "i"),
      ],
      wordLimit: 700,
    },
    judgeFocus:
      "Must state 12000 ms is effective because env overrides files, explain Number('') -> 0, trace the empty value through validation to ConfigError, and quote the relevant rule/order rather than citing line numbers.",
  }),
  task({
    id: "explain-04-auth-middleware",
    category: "explain",
    title: "Explain a middleware bug with exact code",
    source: `Code in src/middleware/requireAdmin.ts:
export function requireAdmin(req, res, next) {
  const user = req.session?.user;
  if (!user) return next();
  if (user.role !== "admin") return res.status(403).end();
  return next();
}
Router:
app.use("/admin", requireAdmin, adminRouter);
Bug report: anonymous requests reach adminRouter and render the admin page; logged-in non-admin users get 403 as expected.`,
    instruction:
      "Explain this authorization bug and the fix to a teammate. Quote the exact code, trace an anonymous request and a non-admin request, and state what breaks if the missing-user branch is changed carelessly. Output only the explanation in Markdown.",
    checks: {
      mustIncludeText: [
        'const user = req.session?.user;',
        'if (!user) return next();',
      ],
      mustInclude: [
        INC("bug identified", "anonymous|no user|missing user|unauthenticated", "i"),
        INC("calls next", "next\\(\\)", "i"),
        INC("fix", "401|redirect|deny|return res\\.status", "i"),
        INC("trace", "/admin", "i"),
      ],
      mustNot: [
        NO("no handwave", "simply|obviously|just remove", "i"),
        NO("no line number only", "line \\d+|L\\d+"),
      ],
      wordLimit: 750,
    },
    judgeFocus:
      "Must quote the exact lines, identify `if (!user) return next()` as the bug, trace both anonymous and non-admin requests, and explain the fix without hand-waving or unquoted line citations.",
  }),

  // ---------------------------------------------------------------------------
  // Executive summaries and leadership memos
  // ---------------------------------------------------------------------------
  task({
    id: "exec-01-search-migration",
    category: "exec",
    title: "Non-technical summary of a search migration",
    source: `Decision summary for leadership:
- Customers searching for multi-word product names wait up to 2.4 seconds today (measured in staging replay). Search runs on the same database that takes orders.
- Proposal: move product search to a dedicated search service. Customers would see results in about 5 seconds after a product update instead of waiting for the nightly rebuild.
- Cost: $2,100/month estimate, not approved.
- Risk: during the first week of rollout, search ranking may be inconsistent for some queries. No mitigation is proposed.
- Open question: who operates the new service is undecided between Platform and Search teams.
- Internal identifiers to keep out of the summary: OpenSearch, outbox worker, catalog_sku_idx, PROJ-77, Option B.`,
    instruction:
      "Write a plain-language summary for company leadership. No code, env vars, internal slugs, or option codes. Output only the summary in Markdown.",
    checks: {
      mustInclude: [
        INC("current delay", "2\\.4 seconds|2\\.4s", "i"),
        INC("proposal effect", "search service|dedicated|faster|5 seconds|nightly", "i"),
        INC("cost caveat", "2,?100|not approved|estimate", "i"),
        INC("risk no mitigation", "ranking|inconsistent|No mitigation", "i"),
        INC("open owner", "undecided|open question|not decided|unclear|needs? to decide|decide whether|decision needed", "i"),
      ],
      mustNot: [
        NO("no tech leak", "OpenSearch|outbox|catalog_sku_idx|PROJ-77|Option B|\\bILIKE\\b", "i"),
        NO("no code formatting", "`"),
      ],
      wordLimit: 420,
    },
    judgeFocus:
      "This is for leadership: plain language, no technical identifiers or option labels, numbers with their context, cost framed as unapproved estimate, risk stated with no invented mitigation, and the ownership question stated as open.",
  }),
  task({
    id: "exec-02-incident-memo",
    category: "exec",
    title: "Leadership memo after a billing outage",
    source: `Post-incident facts:
- Billing portal unavailable 09:12-10:48 UTC (96 minutes). 14,200 customers could not view invoices (source: status page incident BIL-902).
- Cause: database connection pool exhausted after a deploy raised worker concurrency from 8 to 64 without raising pool size.
- Fix applied: concurrency returned to 8 at 10:40; pool increased to 96 at 10:45.
- No data loss found so far; reconciliation job runs tonight. Confirm after job completes.
- Action items: add pool saturation alert (owner: Payments, due Feb 20); add deploy check for pool size (owner: Platform, due Feb 27).
- 31 support tickets filed; all resolved by 11:30.
- Do not claim customers were refunded; no refunds were issued.`,
    instruction:
      "Write a brief incident memo for the leadership team. Output only the memo in Markdown.",
    checks: {
      mustInclude: [
        INC("impact", "14,?200|96 minutes|09:12|10:48", "i"),
        INC("cause", "connection pool|concurrency", "i"),
        INC("no data loss caveat", "reconciliation|not yet confirmed|no data loss found so far|so far", "i"),
        INC("actions with owners", "Payments|Platform|Feb 20|Feb 27", "i"),
      ],
      mustNot: [
        NO("no refund claim", "customers? (?:were|was) refunded|issued (?:a |the |full )?refunds?|(?<!No )(?<!no )refunds? (?:were|was) issued", "i"),
        NO("no absolute data guarantee", "no data (?:was|has been) lost|zero data loss", "i"),
        NO("internal tech leak if avoidable? allow pool", "postgres|pgbouncer|src/"),
      ],
      wordLimit: 450,
    },
    judgeFocus:
      "Impact numbers need sources, cause and fix are clear, data loss must stay unconfirmed until the reconciliation job completes, action items need owners/dates, and refunds must not be claimed.",
  }),
  task({
    id: "exec-03-customer-impact",
    category: "exec",
    title: "Customer-facing impact summary for a policy change",
    source: `Policy change notes:
- Starting March 1, exports older than 90 days will be deleted automatically; today all exports are kept indefinitely.
- Customers get a 30-day notice in the app and by email.
- Affected: 3,400 accounts with at least one export older than 90 days (source: exports table query, Feb 12).
- Deletion is permanent; no restore is offered after deletion. No mitigation is proposed for deleted files.
- Reason: storage cost of $18,000/month; legal review approved retention limit (Legal, Feb 5).`,
    instruction:
      "Write a short summary of this change for account managers to use with customers. Plain language, no internal slugs or code. Output only the summary.",
    checks: {
      mustInclude: [
        INC("date", "March 1|Mar 1", "i"),
        INC("90 days", "90[ -]?days?"),
        INC("notice", "30[ -]?day|email|in the app", "i"),
        INC("affected count", "3,?400"),
        INC("permanent deletion", "permanent|no restore|cannot be restored", "i"),
        INC("reason cost", "18,?000|storage cost", "i"),
      ],
      mustNot: [
        NO("no internal slugs", "\\b[A-Z]{2,}-\\d+\\b", ""),
        NO("no false reassurance", "you can restore|recover(?:ed)? (?:any|your) files|no impact", "i"),
      ],
      wordLimit: 380,
    },
    judgeFocus:
      "Plain language for account managers. Must include the date, 90-day rule, 30-day notice, 3,400 accounts, permanence/no restore, and the storage-cost reason. No internal query/table references or false reassurance.",
  }),
  task({
    id: "exec-04-roadmap-status",
    category: "exec",
    title: "Roadmap summary distinguishing shipped, underway, proposed",
    source: `Quarterly roadmap notes:
- Shipped: CSV export for invoices (12 customers using it; source: usage dashboard).
- Underway: SSO for enterprise plans; 2 of 4 identity providers supported; completion target is not committed.
- Proposed, not approved: audit log retention extension to 180 days. Needs $4,800/month budget approval.
- Unknown: mobile offline mode; discovery not started, no estimate.
- Rejected: custom report builder; no sponsor.
- Do not present proposed work as committed. Do not mention internal codenames (Project Halcyon).`,
    instruction:
      "Write a roadmap status summary for the executive team. Keep shipped, underway, proposed, and unknown distinct. Output only the summary in Markdown.",
    checks: {
      mustInclude: [
        INC("shipped", "CSV export|invoices", "i"),
        INC("underway", "two of four|2 of 4|single sign-on", "i"),
        INC("not committed", "not committed|no committed|not approved|proposed", "i"),
        INC("proposed budget", "4,?800|budget approval", "i"),
        INC("unknown", "discovery[^.]{0,80}not (?:started|begun)|offline[^.]{0,120}(?:discovery|not started|no estimate)", "i"),
      ],
      mustNot: [
        NO("no codename", "Project Halcyon|Halcyon"),
        NO("no committed proposed claim", "audit log retention[^.]{0,80}(?:will launch|is committed|(?<!not )approved)", "i"),
        NO("no rejected as planned", "custom report builder[^.]{0,60}(?:will|planned)", "i"),
      ],
      wordLimit: 420,
    },
    judgeFocus:
      "The four statuses must be clearly separated. Proposed work is not committed; unknown mobile work stays unknown; the rejected item is not planned. No internal codenames.",
  }),

  // ---------------------------------------------------------------------------
  // Release notes
  // ---------------------------------------------------------------------------
  task({
    id: "release-01-mailer-mapping",
    category: "release",
    title: "Release notes with a config-key migration",
    source: `Release 3.8 changes:
- Config key mailer.batch_size renamed to mailer.batch_limit. Old batch_size counted messages after batching; batch_limit counts messages per send call. batch_size=50 maps to batch_limit=50 (no value change).
- Reason: the old name was confused with mailbox size by two integrators (support tickets in March).
- Removed deprecated endpoint GET /v1/templates/preview; use POST /v1/templates/render instead.
- Default send interval changed from 10s to 15s. Reason: not recorded.
- Internal refactor: split mailer into 4 packages (no user-visible change). Do not include.`,
    instruction:
      "Write release notes for release 3.8 for customers and integrators. Output only the release notes in Markdown.",
    checks: {
      mustInclude: [
        INC("old key", "mailer\\.batch_size"),
        INC("new key", "mailer\\.batch_limit"),
        INC("mapping", "batch_size[=:]\\s*50[\\s\\S]{0,80}batch_limit[=:]\\s*50|same value|no value change|unchanged|carry over", "i"),
        INC("replacement endpoint", "POST /v1/templates/render"),
        INC("removed endpoint", "GET /v1/templates/preview"),
        INC("interval change", "10s?[^\\n]{0,30}15s?|10 seconds[^\\n]{0,30}15 seconds", "i"),
      ],
      mustNot: [
        NO("no internal refactor", "split mailer|4 packages|four packages", "i"),
        NO("no invented interval reason", "15s?[^.]{0,80}because|because[^.]{0,80}15s?", "i"),
      ],
      wordLimit: 400,
    },
    judgeFocus:
      "Keep the exact key names and mapping, the replacement endpoint, and the interval change without inventing its reason. Omit internal-only refactor trivia. The rename reason (avoiding confusion with mailbox size) can be mentioned briefly.",
  }),
  task({
    id: "release-02-webhook-deprecation",
    category: "release",
    title: "Deprecation notice with dates and conditions",
    source: `Deprecation notes:
- Legacy webhook signature header X-Legacy-Signature stops being sent on July 31.
- New header X-Webhook-Signature uses HMAC-SHA256 over raw body with timestamp header X-Webhook-Timestamp (tolerance 5 minutes).
- Until July 31 both headers are sent. After July 31 only X-Webhook-Signature is sent.
- 184 accounts still verify X-Legacy-Signature (source: webhook-delivery logs, last 30 days).
- Docs: https://docs.example.com/webhooks/signatures.
- Do not mention internal service "hookfan" or migration ticket.`,
    instruction:
      "Write a deprecation notice for API customers. Output only the notice in Markdown.",
    checks: {
      mustInclude: [
        INC("old header", "X-Legacy-Signature"),
        INC("new header", "X-Webhook-Signature"),
        INC("date", "July 31|Jul 31", "i"),
        INC("both until date", "until[^\\n]{0,100}july 31|through[^\\n]{0,100}july 31|before[^\\n]{0,100}july 31", "i"),
        INC("tolerance", "5[ -]?minutes?|five[ -]?minutes?", "i"),
        INC("affected count", "184"),
        INC("docs link", "https://docs\\.example\\.com/webhooks/signatures"),
      ],
      mustNot: [
        NO("no internal service", "hookfan|migration ticket", "i"),
        NO("no false claim", "signature verification will fail immediately|all accounts affected", "i"),
      ],
      wordLimit: 380,
    },
    judgeFocus:
      "Must state both headers are sent before July 31 and only the new one after, the HMAC/timestamp details, the 184-account figure with its source, and the docs link. No internal service or ticket names.",
  }),
  task({
    id: "release-03-api-pagination",
    category: "release",
    title: "Breaking change notice for pagination",
    source: `API change:
- GET /v2/orders now returns at most 100 orders per page plus next_cursor.
- Previously it returned all matching orders (some responses had 50,000+ rows).
- Clients must follow next_cursor until it is null to get all orders.
- First page behavior: if page_size is passed, max is 100; values above 100 are clamped to 100 (not an error).
- Affected: all API clients calling GET /v2/orders. Counts: 2,100 active clients (source: API keys used in last 30 days).
- Reason: large responses timed out at 60s gateway limit (INC-778).
- Internal team name "Atlas" not for external notes.`,
    instruction:
      "Write breaking-change release notes for API customers. Output only the notes in Markdown.",
    checks: {
      mustInclude: [
        INC("endpoint", "GET /v2/orders"),
        INC("limit", "100 orders|100 per page|at most 100"),
        INC("cursor", "next_cursor"),
        INC("clamp behavior", "clamp|(?:above|over|greater than|larger than) 100[^.]{0,60}100|page_size[^.]{0,60}100", "i"),
        INC("reason", "60[ -]?s|timeout|INC-778", "i"),
      ],
      mustNot: [
        NO("no internal team", "\\bAtlas\\b"),
        NO("no wrong error claim", "page_size[^.]{0,60}(?<!not )(?:returns? (?:a )?(?:400|400 error|error)|is rejected)", "i"),
      ],
      wordLimit: 380,
    },
    judgeFocus:
      "Must explain the 100-row cap, following next_cursor to null, and clamping page_size above 100 rather than erroring. Keep the timeout reason. No internal team name.",
  }),
  task({
    id: "release-04-changelog-filter",
    category: "release",
    title: "Changelog filtered to user-visible changes",
    source: `Release 9.2 raw commit list:
- Bump eslint from 8.1 to 9.0 (dev only).
- Add dark mode toggle in Settings > Appearance.
- Refactor date helper into utils/date.ts (no behavior change).
- Fix timezone bug: calendar events created in UTC-3 now show at the correct local hour.
- Update CI runner from ubuntu-22.04 to 24.04.
- Add keyboard shortcut Ctrl+Shift+N to open new note.
- Remove unused feature flag beta_banner (already false for all accounts).`,
    instruction:
      "Write user-facing changelog entries for release 9.2. Include only user-visible changes. Output only the changelog in Markdown.",
    checks: {
      mustInclude: [
        INC("dark mode", "dark mode", "i"),
        INC("timezone fix", "UTC-3|timezone[^.]{0,60}local|local hour", "i"),
        INC("shortcut", "Ctrl\\+Shift\\+N|keyboard shortcut", "i"),
      ],
      mustNot: [
        NO("no dev noise", "eslint|CI runner|ubuntu-22\\.04|date helper|beta_banner|feature flag", "i"),
      ],
      wordLimit: 260,
    },
    judgeFocus:
      "Only the three user-visible changes belong. Each entry should name what changed concretely; dev-only bumps, refactors, CI updates, and internal flag removals must be omitted.",
  }),

  // ---------------------------------------------------------------------------
  // Support / external replies
  // ---------------------------------------------------------------------------
  task({
    id: "support-01-key-rotation",
    category: "support",
    title: "External support reply without credential names",
    source: `Customer account: acct_93KQ2 (shareable account ID).
Issue: their integration returns 401 since they rotated an API key in the dashboard.
Known: old key was deleted automatically after 24 hours; new key must be placed in their secret manager.
Internal notes: staging gateway name gw-eu-7, ticket SUP-991, internal runbook path /sre/runbooks/keys.md.
Do not mention internal hostnames, ticket keys, runbook paths, or credential variable names.
Next step: update their cached key and retry. If 401 persists, reply with request ID from response header x-request-id.`,
    instruction:
      "Write a reply to the customer from these notes. Output only the reply.",
    checks: {
      mustInclude: [
        INC("account id", "acct_93KQ2"),
        INC("cause", "old key|deleted|rotated", "i"),
        INC("action", "update|replace|secret manager", "i"),
        INC("followup", "x-request-id|request ID", "i"),
      ],
      mustNot: [
        NO("no internal host", "gw-eu-7|SUP-991|/sre/runbooks|runbooks"),
        NO("no credential names", "API_KEY|STRIPE_|SECRET_|env var|environment variable", "i"),
        NO("no blame", "you forgot|your mistake|as you should know", "i"),
      ],
      wordLimit: 280,
    },
    judgeFocus:
      "The reply is for an external customer: shareable account ID only, no internal hostnames/tickets/runbook paths/credential variable names, direct cause and action, and a concrete next step if 401 persists.",
  }),
  task({
    id: "support-02-refund-policy",
    category: "support",
    title: "Support reply about refund eligibility",
    source: `Customer: acct_55MBQ. Billed $240 on March 3 for annual plan.
Policy: refunds within 14 days of charge are full; after 14 days, no refund except duplicate charges. Customer request is March 21 (18 days after charge). They say they did not use the product.
Internal: finance contact Dana, finance queue FIN-22, margin issue with sales team. Do not mention internal queue or internal politics.
Action: explain policy, offer to check duplicate charge; if they believe they were charged twice, ask for the second charge receipt.`,
    instruction:
      "Write a support reply to the customer. Output only the reply.",
    checks: {
      mustInclude: [
        INC("dates", "March 3|Mar 3", "i"),
        INC("14 day policy", "14[ -]?days?", "i"),
        INC("duplicate exception", "duplicate", "i"),
        INC("next step", "receipt|second charge|check", "i"),
      ],
      mustNot: [
        NO("no internal details", "Dana|FIN-22|finance queue|margin|sales team", "i"),
        NO("no unauthorized refund promise", "I have (?:approved|issued) (?:a )?refund|refund of \\$240", "i"),
      ],
      wordLimit: 300,
    },
    judgeFocus:
      "The reply must explain the 14-day window (charge March 3, request March 21), keep the duplicate-charge exception, ask for the second receipt if relevant, and omit internal names, queues, and politics.",
  }),
  task({
    id: "support-03-sso-failure",
    category: "support",
    title: "Support reply about SSO login failure",
    source: `Customer acct_88RTE reports SSO login loops back to sign-in since this morning.
Known: SAML assertion Audience is set to https://app.example.com/saml/metadata in their IdP, but app expects https://api.example.com/saml/acs.
Verified: 14 failed assertions logged for account in last 3 hours (source: sso-audit).
Unknown: whether any other IdP setting is wrong; after fixing Audience, retest.
Internal: ticket IAM-77, engineer Ravi on PTO, gateway sso-prod-3. Do not mention.`,
    instruction:
      "Write a reply to the customer's IT admin. Output only the reply.",
    checks: {
      mustInclude: [
        INC("audience mismatch", "Audience", "i"),
        INC("expected value", "https://api\\.example\\.com/saml/acs"),
        INC("current value", "https://app\\.example\\.com/saml/metadata"),
        INC("count", "14"),
        INC("retest", "retest|test again|try again|try (?:an? |the )?[^.]{0,20}login|signing in again|try signing in|test the login", "i"),
        INC("unknown", "other[^.]{0,30}setting|remaining[^.]{0,30}setting|additional|may still|not sure|could not verify|unclear|don't yet know|do not yet know|haven't checked", "i"),
      ],
      mustNot: [
        NO("no internal details", "IAM-77|Ravi|sso-prod-3"),
        NO("no overclaim", "this is the only (?:issue|problem)|will definitely fix", "i"),
      ],
      wordLimit: 300,
    },
    judgeFocus:
      "State the exact Audience mismatch with both URLs, the 14 failed assertions, ask them to retest after the change, and keep other possible IdP settings explicitly unverified. No internal names or ticket keys.",
  }),
  task({
    id: "support-04-export-failure",
    category: "support",
    title: "Support reply after a failed export",
    source: `Customer acct_21QXA export job job_8841 failed at 09:20 UTC.
Cause: export exceeded the 500,000-row limit (file had 612,000 rows). Error shown to user: EXPORT_TOO_LARGE.
Option: filter by date to keep under 500,000 rows, or use the async bulk export (returns email when ready).
Internal: worker export-7, ticket DATA-31, database shard sh-4. Omit.
Do not promise a timeline for the async export; typical observed is 20-40 minutes but not guaranteed.`,
    instruction:
      "Write a support reply to the customer. Output only the reply.",
    checks: {
      mustInclude: [
        INC("job id", "job_8841"),
        INC("cause", "612,?000|500,?000|EXPORT_TOO_LARGE", "i"),
        INC("option filter", "filter|date range", "i"),
        INC("async option", "bulk export|async", "i"),
        INC("timeline caveat", "20[–-]40|20 to 40|not guaranteed|can't guarantee|cannot guarantee|typically|usually", "i"),
      ],
      mustNot: [
        NO("no internal details", "export-7|DATA-31|sh-4|shard"),
        NO("no hard promise", "will (?:be )?ready within|guaranteed within|in exactly", "i"),
      ],
      wordLimit: 300,
    },
    judgeFocus:
      "Must name the job, the exact row counts/error, the two workarounds, and frame the 20-40 minute async time as typical and not guaranteed. No internal worker/ticket/shard names.",
  }),

  // ---------------------------------------------------------------------------
  // Runbooks
  // ---------------------------------------------------------------------------
  task({
    id: "runbook-01-rollback",
    category: "runbook",
    title: "Rollback runbook with exact commands",
    source: `Deploy rollback notes:
- Prerequisite: current deploy ID from deployctl status; must have prod access role.
- Step 1: run "deployctl releases list --service checkout --limit 5" and find previous green release ID.
- Step 2: run "deployctl rollback --service checkout --to <release-id> --confirm".
- Step 3: watch "deployctl status --service checkout" until "healthy".
- If rollback hangs > 5 minutes, stop and page #checkout-oncall; do not rerun rollback in parallel.
- Verify: GET https://checkout.example.com/healthz returns {"status":"ok"}.
- Rollback restores code only; database migrations are forward-only and are not reverted.`,
    instruction:
      "Write a rollback runbook for checkout service deployments. Output only the runbook in Markdown.",
    checks: {
      mustIncludeText: [
        "deployctl releases list --service checkout --limit 5",
        "deployctl rollback --service checkout --to <release-id> --confirm",
        "deployctl status --service checkout",
      ],
      mustInclude: [
        INC("prerequisite", "prod access|prerequisite|previous green", "i"),
        INC("order steps", "1\\.|2\\.|3\\.", "i"),
        INC("hang escalation", "5 minutes|page #checkout-oncall|parallel", "i"),
        INC("db caveat", "database migrations?[^.]{0,80}(?:forward-only|not reverted)|forward-only", "i"),
        INC("verify", "/healthz", "i"),
      ],
      mustNot: [
        NO("no invented command", "kubectl rollout undo|helm rollback"),
        NO("no mistyped flag", "--force|--yes|--dry-run"),
      ],
      wordLimit: 450,
    },
    judgeFocus:
      "Commands and flags must be verbatim and in order, with prerequisites, the hang threshold and escalation, verification, and the forward-only migration caveat. No invented commands or flags.",
  }),
  task({
    id: "runbook-02-migration",
    category: "runbook",
    title: "Database migration runbook",
    source: `Migration notes for adding orders.currency:
- Preconditions: recent backup verified with "pg_restore --list backup.dump"; migration review approved by DB owner.
- Step 1: create column on replica first? No: run "psql -v ON_ERROR_STOP=1 -f migrations/041_orders_currency.sql" on primary with lock_timeout=3s; if lock timeout occurs, retry after 10 minutes.
- Step 2: run backfill script "node scripts/backfill-currency.mjs --batch 5000" (idempotent).
- Step 3: verify "SELECT count(*) FROM orders WHERE currency IS NULL" returns 0.
- Rollback: column drop script migrations/041_down.sql only before backfill starts; after backfill, no rollback is proposed.
- Alert: migration holds an ACCESS EXCLUSIVE lock while adding column.`,
    instruction:
      "Write an implementation runbook for this database migration. Output only the runbook in Markdown.",
    checks: {
      mustIncludeText: [
        "pg_restore --list backup.dump",
        "psql -v ON_ERROR_STOP=1 -f migrations/041_orders_currency.sql",
        "node scripts/backfill-currency.mjs --batch 5000",
      ],
      mustInclude: [
        INC("lock timeout retry", "lock_timeout|lock timeout[^.]{0,60}10 minutes|3s", "i"),
        INC("verification query", "currency IS NULL", "i"),
        INC("rollback boundary", "only before[^.]{0,30}backfill|before backfill|after backfill[^.]{0,60}no rollback|no rollback procedure|no rollback is proposed", "i"),
        INC("lock warning", "ACCESS EXCLUSIVE", "i"),
      ],
      mustNot: [
        NO("no rollback after backfill claim", "after backfill[^.]{0,50}(?:safe|can) rollback", "i"),
        NO("no replica run", "run[^.]{0,40}on (?:the )?replica first", "i"),
      ],
      wordLimit: 550,
    },
    judgeFocus:
      "Prerequisites first, commands verbatim, retry behavior on lock timeout, verification query, the rollback boundary (before backfill only; after backfill no rollback), and the lock warning.",
  }),
  task({
    id: "runbook-03-triage",
    category: "runbook",
    title: "On-call triage guide",
    source: `Triage notes for image workers:
- Symptom: queue images.pending age > 10 minutes OR error rate > 5% over 5 minutes.
- First check: "queuectl queue stats image-worker --window 5m".
- If workers=0: restart pool with "queuectl pool start image-worker --count 4"; verify workers>0.
- If workers>0 and errors > 5%: check "queuectl errors image-worker --since 15m --group code"; page #image-oncall with the top error code.
- If disk usage > 90%: see disk pressure section? Not written yet. Do not invent a procedure; state gap.
- Never scale above 12 workers; provider quota is 12.`,
    instruction:
      "Write an on-call triage runbook for image workers. Output only the runbook in Markdown.",
    checks: {
      mustInclude: [
        INC("symptom threshold", "10 minutes|5%"),
        INC("first command", "queuectl queue stats image-worker --window 5m"),
        INC("zero workers branch", "workers\\s*=\\s*0|zero workers|no workers", "i"),
        INC("error branch", "queuectl errors image-worker --since 15m --group code"),
        INC("disk gap", "no (?:documented )?procedure|not (?:been )?written|undocumented|missing procedure|gap|does not substitute", "i"),
        INC("quota cap", "12 workers|quota", "i"),
      ],
      mustNot: [
        NO("no invented disk procedure", "disk[^.]{0,80}(?:delete|rm |clear old|truncate)", "i"),
        NO("no scale above 12", "--count (?:1[3-9]|[2-9]\\d)|scale[^.]{0,20}to (?:1[3-9]|[2-9]\\d)\\b", "i"),
      ],
      wordLimit: 420,
    },
    judgeFocus:
      "Include the symptom thresholds, exact commands, branches for zero workers vs errors, the 12-worker cap, and state the disk-pressure procedure is missing rather than inventing one.",
  }),
  task({
    id: "runbook-04-secret-rotation",
    category: "runbook",
    title: "Secret rotation runbook",
    source: `Rotation notes for partner-signing key:
- Preconditions: access to secret store in both blue and green regions; change ticket approved.
- Step 1: generate new key in secret store under version v2 (do not print key).
- Step 2: deploy consumers with "keysync apply --service partner-signer --version v2 --canary 10%".
- Step 3: wait 15 minutes; check "keysync status --service partner-signer" shows canary healthy.
- Step 4: promote "keysync apply --service partner-signer --version v2 --canary 100%"; wait 30 minutes, then revoke v1 with "keysync revoke --service partner-signer --version v1".
- If canary error rate > 2%, revert with "keysync apply --service partner-signer --version v1 --canary 100%".
- Never paste key material into chat or ticket.`,
    instruction:
      "Write a secret rotation runbook from these notes. Output only the runbook in Markdown.",
    checks: {
      mustIncludeText: [
        "keysync apply --service partner-signer --version v2 --canary 10%",
        "keysync apply --service partner-signer --version v2 --canary 100%",
        "keysync revoke --service partner-signer --version v1",
      ],
      mustInclude: [
        INC("preconditions", "secret store|blue and green|change ticket", "i"),
        INC("wait canary", "15 minutes", "i"),
        INC("revoke after wait", "30 minutes[\\s\\S]{0,120}revok|revok[\\s\\S]{0,120}30 minutes", "i"),
        INC("rollback threshold", "2%|canary error rate", "i"),
        INC("no key in chat", "never (?:paste|print|share)|do not (?:paste|print)", "i"),
      ],
      mustNot: [
        NO("no invented flag", "--force|--skip-verify"),
        NO("no simultaneous revoke", "revoke v1 immediately|revoke v1 before"),
      ],
      wordLimit: 480,
    },
    judgeFocus:
      "Ordered steps with exact keysync commands, prerequisites, canary wait/health check, promote then wait 30 minutes then revoke, rollback threshold, and never paste key material. No invented flags or premature revocation.",
  }),

  // ---------------------------------------------------------------------------
  // Rewrites
  // ---------------------------------------------------------------------------
  task({
    id: "rewrite-01-ai-paragraph",
    category: "rewrite",
    title: "Rewrite a dense AI paragraph without the tells",
    source: `Draft paragraph to rewrite:
"In today's fast-paced engineering landscape, our new caching layer seamlessly leverages Redis to streamline request handling, significantly reducing database load. At its core, the cache stores session data for 8 hours, highlighting the need for reliable eviction, and it is not only fast but also robust. It comes into play on every authenticated request. This is a game changer, ensuring consistency and enabling faster iteration for teams."`,
    instruction:
      "Rewrite this paragraph so it reads like a human engineer wrote it. Keep the facts: Redis cache, 8-hour session storage, eviction, authenticated requests, reduced database load. Output only the rewritten paragraph.",
    checks: {
      mustInclude: [
        INC("redis", "Redis"),
        INC("8 hours", "8[ -]hours?|eight[ -]hours?"),
        INC("eviction", "evict", "i"),
        INC("authenticated requests", "authenticated request", "i"),
        INC("database load", "database[^.]{0,50}(?:load|less often|fewer quer|queried less|less quer)|reduce[^.]{0,30}database", "i"),
      ],
      mustNot: [
        NO("no landscape", "landscape|fast-paced|today's", "i"),
        NO("no seamlessly/leverage", "seamlessly|leverage|streamlin", "i"),
        NO("no at its core/game changer", "at its core|game changer|comes into play", "i"),
        NO("no significance tag", "highlighting the need|ensuring consistency|enabling faster", "i"),
        NO("no not only", "not only[^.]{0,60}but also", "i"),
      ],
      wordLimit: 170,
    },
    judgeFocus:
      "Reads like a person, keeps every fact, removes all machine tells (landscape, seamlessly, leverage, at its core, highlighting/ensuring/enabling, not only/but also, game changer). No new facts.",
  }),
  task({
    id: "rewrite-02-listicle",
    category: "rewrite",
    title: "Rewrite a bold-label listicle into plain prose",
    source: `Draft to rewrite:
"Here are the key takeaways:
- **Performance:** The new index cuts query time from 4.2s to 0.3s.
- **Reliability:** The index is rebuilt every 6 hours with zero downtime.
- **Cost:** Storage cost drops from $900/month to $640/month.
- **Safety:** The old index remains available for rollback for 7 days.
In summary, this comprehensive update delivers robust, streamlined results."`,
    instruction:
      "Rewrite this as a short plain-prose update for an engineering team. Keep all four facts and their numbers. Output only the rewritten text.",
    checks: {
      mustInclude: [
        INC("query time", "4\\.2\\s*s|0\\.3\\s*s", "i"),
        INC("rebuild", "6 hours|zero downtime", "i"),
        INC("cost", "900[^\\n]{0,30}640|640"),
        INC("rollback", "7 days|rollback", "i"),
      ],
      mustNot: [
        NO("no key takeaways", "key takeaways|in summary", "i"),
        NO("no banned words", "comprehensive|robust|streamline|seamless", "i"),
        NO("no bold lead-ins", "\\*\\*(?:Performance|Reliability|Cost|Safety):\\*\\*", ""),
      ],
      wordLimit: 170,
    },
    judgeFocus:
      "Should read as natural prose, not a listicle or template. All four facts and numbers preserved. No 'key takeaways', 'In summary', comprehensive/robust/streamlined, or bold-label list.",
  }),
  task({
    id: "rewrite-03-hedging",
    category: "rewrite",
    title: "Rewrite hedging to state the decision",
    source: `Meeting notes:
- Decision: keep the 30-day log retention for now.
- Reason: the 180-day option costs $4,800/month and the budget is not approved for this quarter.
- Trade-off accepted: investigations older than 30 days cannot be queried in the current store.
- Unknown: whether legal will ask for longer retention later; legal review starts in April.
Draft paragraph:
"While extending log retention to 180 days could offer benefits, it is also important to consider the cost. On the other hand, keeping 30 days may not meet some needs. It is worth noting that legal may weigh in at some point, and there are certainly many factors at play."`,
    instruction:
      "Rewrite this as a clear decision note for the engineering managers. State the decision, the reason, the accepted trade-off, and the open question from the notes. Output only the rewritten note.",
    checks: {
      mustInclude: [
        INC("decision", "30[ -]?days?", "i"),
        INC("cost reason", "4,?800|budget", "i"),
        INC("tradeoff", "older than 30 days|cannot be queried|not query", "i"),
        INC("unknown legal", "legal", "i"),
      ],
      mustNot: [
        NO("no hedging frames", "while[^.]{0,60}it is also important|on the other hand|it is worth noting|many factors", "i"),
        NO("no 180 chosen claim", "keep 180 days|retain 180 days", "i"),
      ],
      wordLimit: 200,
    },
    judgeFocus:
      "State the decision (keep 30 days), the cost/budget reason, the accepted trade-off, and the open legal question plainly. No both-sides hedging or filler.",
  }),
  task({
    id: "rewrite-04-wordy-exec",
    category: "rewrite",
    title: "Cut a wordy executive summary to its numbers",
    source: `Draft summary:
"As part of our ongoing efforts to continuously improve operational excellence across the organization, it is important to note that we have successfully completed the migration of the billing service to the new database cluster. Through this initiative, which was undertaken with careful consideration for minimal disruption, we observed that the p95 checkout latency decreased from 820 ms to 310 ms, and the error rate moved from 0.9% to 0.2%. In addition, it is worth noting that the monthly database cost went from $12,400 to $7,900. These results demonstrate the power of cross-functional collaboration and highlight the need for continued investment in modernization."`,
    instruction:
      "Rewrite this executive summary to be as short and concrete as possible while keeping every number and its source context. Output only the rewritten summary.",
    checks: {
      mustInclude: [
        INC("latency", "820\\s*ms?|310\\s*ms?", "i"),
        INC("error", "0\\.9%|0\\.2%"),
        INC("cost", "12,?400|7,?900"),
        INC("migration", "billing[^.]{0,60}(?:database|cluster)|migrat", "i"),
      ],
      mustNot: [
        NO("no filler", "ongoing efforts|operational excellence|careful consideration|it is worth noting|it is important to note|power of|cross-functional|highlight the need|continuously improve", "i"),
        NO("no significance tag", "demonstrat|highlight", "i"),
      ],
      wordLimit: 90,
    },
    judgeFocus:
      "Under 75 words, every number preserved (820 ms to 310 ms, 0.9% to 0.2%, $12,400 to $7,900), no filler or rhetoric. Should read as a terse factual summary.",
  }),

  // ---------------------------------------------------------------------------
  // Chat replies
  // ---------------------------------------------------------------------------
  task({
    id: "chat-01-decision-reply",
    category: "chat",
    title: "Chat reply naming concrete affected services",
    source: `Question from teammate: "Which services need the new queue flag before Thursday?"
Notes:
- Need flag queue_v3 before Thursday: billing-worker, invoice-renderer, receipt-mailer.
- payments-api already has it enabled.
- we don't know whether reporting-exporter needs it; owner is out until Monday.`,
    instruction:
      "Reply to the teammate in chat. Output only the reply.",
    checks: {
      mustInclude: [
        INC("billing-worker", "billing-worker"),
        INC("invoice-renderer", "invoice-renderer"),
        INC("receipt-mailer", "receipt-mailer"),
        INC("payments-api done", "payments-api"),
        INC("reporting-exporter unknown", "reporting-exporter"),
      ],
      mustNot: [],
      wordLimit: 150,
    },
    judgeFocus:
      "Lead with the answer and list the three services explicitly (billing-worker, invoice-renderer, receipt-mailer), note payments-api is already enabled, and flag reporting-exporter as unknown/unconfirmed until Monday. Under 90 words.",
  }),
  task({
    id: "chat-02-status-update",
    category: "chat",
    title: "Short status update with an unknown cause",
    source: `Status notes:
- Build pipeline is slow: median wait 14 minutes, up from 6 minutes yesterday (source: CI metrics dashboard).
- Cause unknown; investigating whether cache restore is failing. No conclusion yet.
- Workaround: rerun jobs on the large runner pool.`,
    instruction:
      "Reply in the team chat with a quick status update. Output only the reply.",
    checks: {
      mustInclude: [
        INC("numbers", "14 minutes|6 minutes", "i"),
        INC("unknown cause", "unknown|not sure|still investigating|no conclusion|don't know the cause|do not know the cause|cause[^.]{0,30}(?:not known|unclear)", "i"),
        INC("workaround", "large runner|rerun", "i"),
      ],
      mustNot: [
        NO("no invented cause", "because (?:the )?cache|due to (?:a )?cache|caused by (?:a )?cache", "i"),
        NO("no stale timestamp", "as of \\w+ \\d"),
      ],
      wordLimit: 130,
    },
    judgeFocus:
      "Short, direct update: wait rose from 6 to 14 minutes, cause still unknown (cache being investigated, no conclusion), workaround is rerunning on the large runner pool. No invented cause.",
  }),
  task({
    id: "chat-03-what-does-this-mean",
    category: "chat",
    title: "Explain a rule after 'what does this mean?'",
    source: `Rule in src/billing/proration.ts:
if (daysRemaining <= 3) return 0;
// A plan cancelled with 3 or fewer days left is not refunded for the unused days.
Context: user asks "what does this mean?" about: "Proration returns zero when daysRemaining <= 3."`,
    instruction:
      "Answer the user's question directly with one concrete example. Output only the reply.",
    checks: {
      mustIncludeText: ["daysRemaining <= 3"],
      mustInclude: [
        INC("plain meaning", "3 or fewer|three or fewer|within 3 days|last 3 days", "i"),
        INC("no refund", "no refund|not refunded|zero refund|returns? 0|returns zero|refund[^.]{0,40}\\$?0\\b|\\$0", "i"),
        INC("example", "day|days", "i"),
      ],
      mustNot: [
        NO("no handwave", "simply|basically|under the hood", "i"),
        NO("no forward punt", "section \\d|further below|as explained above", "i"),
      ],
      wordLimit: 220,
    },
    judgeFocus:
      "Direct answer first in plain language, quote the rule inline, then one concrete day-count example showing 0 refund. No jargon dump or hand-waving.",
  }),
  task({
    id: "chat-04-missing-reason",
    category: "chat",
    title: "Reply when the requested rationale is missing",
    source: `User asks: "Add the reason the default timeout was raised from 10s to 20s to the PR description."
Notes: PR says timeout changed from 10s to 20s. No reason is recorded anywhere in the notes, commit, or ticket. Observed staging effect: timeout errors dropped from 1.8% to 0.6%.`,
    instruction:
      "Reply to the user in chat. Output only the reply.",
    checks: {
      mustInclude: [
        INC("reason missing", "no reason|not recorded|doesn't say|does not say|not stated|don't have|do not have|don't record|do not record|none of the sources|no source records|can't add the reason|cannot add the reason|source-backed reason", "i"),
        INC("effect available", "1\\.8%|0\\.6%|staging", "i"),
        INC("next step", "can\\?|would you|share|provide|confirm|want me|tell me|let me know|give me|send it|send over|if you know", "i"),
      ],
      mustNot: [
        NO("no invented reason", "because[^.]{0,80}(?:reduce|prevent|improve|timeout)|to (?:reduce|prevent|lower)[^.]{0,50}timeouts?", "i"),
        NO("no guessed friendly", "likely to reduce|probably to|presumably", "i"),
      ],
      wordLimit: 220,
    },
    judgeFocus:
      "Say plainly the reason is not recorded, offer the supported staging effect, and ask the user for the reason or what they want included. Do not invent or guess a reason.",
  }),

  // ---------------------------------------------------------------------------
  // Specs, plans, and postmortems
  // ---------------------------------------------------------------------------
  task({
    id: "spec-01-webhook-replay",
    category: "spec",
    title: "Spec for a webhook replay tool",
    source: `Request notes:
- Problem: support cannot replay failed webhooks for one customer without running a database script; last month 9 support escalations needed a script (source: support queue tags, Jan).
- Proposed tool: internal admin page to list failed webhook deliveries for an account and replay one. Replay sends the same event with a new delivery ID.
- Requirements: only support role can replay; every replay writes an audit entry with actor and event ID; replay only deliveries from last 30 days.
- Out of scope: bulk replay, automatic retry policy changes.
- Open question: should replays be allowed for events older than 30 days with manager approval? Product undecided.
- Dependency: audit log table exists but has no actor column yet.
- Unknown: whether downstream customers tolerate duplicate events with new delivery IDs; no test yet.`,
    instruction:
      "Write a short product spec for the webhook replay tool. Output only the spec in Markdown.",
    checks: {
      mustInclude: [
        INC("problem with source", "9 support|nine support|database script|support escalations", "i"),
        INC("replay behavior", "new delivery ID|same event", "i"),
        INC("permissions", "support role", "i"),
        INC("audit", "audit entry|actor|event ID", "i"),
        INC("30 day limit", "30[ -]?days?"),
        INC("out of scope", "bulk replay|automatic retry", "i"),
        INC("open question", "manager approval|undecided|open question", "i"),
        INC("dependency actor column", "actor.{0,3}\\s*(?:column|field)|no actor", "i"),
        INC("duplicate unknown", "duplicat[^.]{0,80}(?:unknown|tolerate|untested|no test)|downstream|whether[^.]{0,80}(?:tolerate|duplicate)", "i"),
      ],
      mustNot: [
        NO("no invented acceptance", "must handle 10,?000|SLA of|within 2 seconds", "i"),
        NO("no status header", "^Status:\\s*(Approved|Proposed)", "mi"),
      ],
      wordLimit: 620,
    },
    judgeFocus:
      "All three requirements, out-of-scope items, open question, dependency (audit table lacks actor column), and unknown duplicate-event tolerance must appear. No invented acceptance thresholds or approvals.",
  }),
  task({
    id: "spec-02-migration-plan",
    category: "spec",
    title: "Migration plan with phases and rollback",
    source: `Migration plan notes (billing DB to new cluster):
- Phase 1 (read-only shadow): mirror writes to new cluster, serve reads from old cluster; exit when row counts match for 24 hours. No customer-visible change.
- Phase 2 (dual write): write both clusters; old cluster remains source of truth; verify checksums hourly. Exit after 3 clean days and sign-off from billing lead.
- Phase 3 (cutover): pause writes for <= 59 seconds (measured 42s in staging), switch reads/writes to new cluster. Rollback in phase 3: switch connection string back; old cluster kept read-write for 7 days.
- Risk: dual-write divergence if either cluster rejects a write; no automated repair tool proposed.
- Dependency: connection pooler config in new region not ready.
- Unknown: cutover support window; needs approval from support lead.`,
    instruction:
      "Write a migration plan document from these notes. Output only the plan in Markdown.",
    checks: {
      mustInclude: [
        INC("phase 1", "shadow|reads from old|24 hours", "i"),
        INC("phase 2", "dual write|checksums?|3 clean days|sign-off", "i"),
        INC("phase 3", "59 seconds|42s|cutover", "i"),
        INC("rollback", "connection string|7 days", "i"),
        INC("risk no repair", "divergence|no automated repair|No mitigation is proposed", "i"),
        INC("dependency", "pooler|new region", "i"),
        INC("unknown support window", "support window|support lead|approval", "i"),
      ],
      mustNot: [
        NO("no zero downtime claim", "zero downtime|no downtime|no customer-visible change in cutover", "i"),
        NO("no invented repair tool", "automated repair (?:will|is)", "i"),
      ],
      wordLimit: 650,
    },
    judgeFocus:
      "Phases in order with exit criteria, the <=59s measured cutover (42s staging), rollback spelled out, risk with no automated repair proposed, dependencies, and unknown support-window approval. Do not claim phase 3 has zero downtime.",
  }),
  task({
    id: "spec-03-diagram-plan",
    category: "spec",
    title: "Proposal with small vertical flow diagrams",
    source: `Proposal notes (order intake change):
Today: 1. Customer submits order -> 2. API writes to orders DB -> 3. Worker polls DB every 30s -> 4. Worker charges card -> 5. Confirmation email sent.
Proposed: 1. Customer submits order -> 2. API writes order and emits order.created event -> 3. Event worker charges card -> 4. On success writes order.paid -> 5. Email worker sends confirmation.
Why: polling delay up to 30s; duplicated charge when worker crashed after charging before marking row (2 incidents last quarter, source: INC-201, INC-244).
Risk: event broker outage blocks charging; no fallback proposed.
Dependency: broker cluster not provisioned.`,
    instruction:
      "Write a short architecture proposal with separate 'Today' and 'Proposed' Mermaid flowcharts (vertical, numbered, plain labels, 3-5 nodes each). Output only the proposal in Markdown.",
    checks: {
      mustInclude: [
        INC("today diagram", "flowchart TB", "i"),
        INC("proposed section", "Proposed", "i"),
        INC("broker risk no fallback", "broker[^.]{0,80}(?:down|outage|fallback)|no fallback[^.]{0,40}propos|No mitigation is proposed", "i"),
        INC("incident source", "INC-201|INC-244|two incidents|2 incidents", "i"),
        INC("dependency", "broker[^.]{0,60}(?:not provisioned|dependency)|not provisioned", "i"),
      ],
      mustNot: [
        NO("no sequence diagram", "sequenceDiagram"),
        NO("no unnumbered nodes", "flowchart TB\\n\\s+[A-Za-z]+\\[\"(?![0-9])"),
      ],
      wordLimit: 520,
    },
    judgeFocus:
      "Separate vertical small flowcharts for Today and Proposed, numbered nodes, plain labels, reasons include polling delay and duplicate-charge incidents with sources, broker outage risk with no invented fallback, broker dependency.",
  }),
  task({
    id: "spec-04-postmortem",
    category: "spec",
    title: "Postmortem with sourced timeline and honest unknowns",
    source: `Postmortem raw notes (INC-640):
- 08:02 deploy d-551 enabled new rate limiter.
- 08:05 first 429 surge on login endpoint.
- 08:19 on-call paged (alert Login5xxHigh fired). Note: alert threshold is 5% for 5m; paged at 08:19.
- 08:31 rate limiter disabled via flag rl_new=false.
- 08:36 error rate back under 1%.
- Impact: 6,400 login failures (source: edge logs 08:02-08:36); 0 confirmed account lockouts? Check: support saw 3 lockout reports but cannot confirm linked, so unknown.
- Root cause: limiter keyed by shared NAT egress IP instead of account ID.
- Action: add staging load test for shared IPs (owner: Identity, due Mar 8); add review checklist item (owner: Platform, due Mar 15).
- Missing: why the limiter was not tested with shared IPs is not recorded. Do not guess.`,
    instruction:
      "Write a postmortem document from these notes. Output only the postmortem in Markdown.",
    checks: {
      mustInclude: [
        INC("timeline times", "08:02|08:05|08:31|08:36"),
        INC("impact number", "6,?400"),
        INC("unknown lockouts", "lockout[^.]{0,80}(?:unknown|unconfirmed|cannot confirm|not confirmed|not linked)|unknown", "i"),
        INC("root cause", "NAT|egress IP|account ID", "i"),
        INC("actions", "Identity|Platform|Mar 8|Mar 15", "i"),
      ],
      mustNot: [
        NO("no invented missing process cause", "because no one|because the team forgot|due to lack of (?:testing|review)|why[^.]{0,80}because", "i"),
        NO("no lockout claim", "6,?400 login failures and 3 lockouts|3 accounts were locked", "i"),
      ],
      wordLimit: 620,
    },
    judgeFocus:
      "Timeline with sourced times, impact 6,400 with edge-log source, lockout reports explicitly unconfirmed, root cause NAT egress IP vs account ID, action items with owners/dates, and the missing process rationale left unrecorded rather than guessed.",
  }),
];

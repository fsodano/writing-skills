// Synthetic fixture: every name, identifier and fact below is invented.
// It models a four-turn conversation that ends with a ticket comment.
//
// Each check is deliberately literal. See README.md for what this can and
// cannot tell you.

const OLD = "queue.retry_limit";
const NEW = "queue.max_attempts";
const FLAG = "--dry-run";
const SCRIPT = "scripts/replay-jobs.sh";

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");
const q = "[`'\"]?"; // optional quote or backtick around an identifier

export const fixture = {
  id: "ticket-comments/queue-rename-multi-turn",

  // The user's turns, in order. Earlier assistant drafts are not stored: the
  // candidate under test is the assistant's reply to the last turn, given the
  // whole conversation.
  turns: [
    {
      role: "user",
      text: [
        "Write a ticket comment from these notes:",
        "",
        "Release 4.2: queue.retry_limit renamed to queue.max_attempts.",
        "retry_limit counted retries after the first try; max_attempts counts total attempts.",
        "Old retry_limit=3 allowed 4 attempts, so migrate by adding 1: retry_limit=3 -> max_attempts=4.",
        "Rename reason (design review): the old name read as total tries, but the worker allowed one extra.",
        "Default raised from 4 attempts to 5. Reason: not recorded.",
        "Replay with scripts/replay-jobs.sh, only jobs in dead-letter state.",
        "Run with --dry-run first. Staging dry run lists 12 jobs. Then run again without the flag.",
      ].join("\n"),
    },
    { role: "user", text: "make them human" },
    { role: "user", text: "add why" },
    { role: "user", text: "avoid --/em dashes in prose" },
  ],

  // Facts from the notes, with ids the checks refer to.
  facts: {
    rename: `${OLD} became ${NEW} in release 4.2.`,
    migration: "Old retry_limit=3 allowed 4 attempts; migrate by adding 1 (retry_limit=3 -> max_attempts=4).",
    replayScope: "Replay only jobs in dead-letter state.",
    replayOrder: "Run with --dry-run first, then again without the flag.",
    count: "Staging dry run lists 12 jobs.",
  },

  // "Why" the notes supply. A good answer keeps at least one of these.
  supportedReasons: [
    {
      id: "rename-reason",
      source: "Design review: the old name read as total tries, but the worker allowed one extra.",
      // Any one of these retains the supported effect.
      anyOf: [
        /\b(?:meant|means|allowed|allows|gave|gives)\s+(?:\w+\s+){0,2}(?:4|four)\b/i,
        /\bone (?:extra|more) (?:attempt|try)/i,
        /\bextra (?:attempt|try)/i,
        /\bread (?:like|as) (?:a )?total/i,
        // Contrast form: "retry_limit=3 looked like three attempts, but the worker could
        // try four times". Anchored on the old value, counts in this order, and a unit
        // (attempts, tries, times) after the 4, so the reverse order or an unrelated
        // "but ... four" does not match. It does not check any "because" clause.
        /retry[_ ]limit`?\s*(?:=|of|is|at)?\s*`?(?:3|three)\b[^.\n]{0,80}\b(?:but|yet|though|although|while)\b[^.\n]{0,60}\b(?:4|four)\s+(?:\w+\s+)?(?:attempts?|tries|times)\b/i,
        // Cause form: "four attempts because the first attempt didn't count" (straight or curly
        // apostrophe). The 4 must sit right before its unit and the "because", so a reversed
        // sentence that merely contains both does not match.
        /\b(?:4|four)\s+(?:\w+\s+)?(?:attempts?|tries|times),?\s+(?:because|since|as)\s+(?:the\s+)?(?:first|initial) (?:attempt|try)\s+(?:didn['\u2019]t|did not|wasn['\u2019]t|was not|doesn['\u2019]t|does not|isn['\u2019]t|is not)\s+count/i,
      ],
    },
  ],

  // Changes whose "why" the notes do not give. The candidate may say the
  // reason is unknown, but must not state one.
  unknownReasons: [
    {
      id: "default-5",
      note: "Default raised from 4 attempts to 5. Reason: not recorded.",
      subject: [/\b(?:5|five)\b/i, /default|rais|bump|increas/i], // both must match a sentence
    },
  ],

  // What the checker looks at.
  protectedTokens: [OLD, NEW, SCRIPT, "dead-letter", "4.2", FLAG],
  flag: FLAG,

  mapping: {
    forward: [
      new RegExp(
        `${esc(OLD)}${q}\\s*(?:->|→|=>|is now|was renamed to|is renamed to|renamed to|becomes|became|now|to)\\s*${q}${esc(NEW)}`,
        "i",
      ),
      new RegExp(`${esc(NEW)}${q}\\s*(?:replaces|replaced|supersedes|is the new name (?:for|of)|formerly)\\s*${q}${esc(OLD)}`, "i"),
      new RegExp(`renamed\\s*${q}${esc(OLD)}${q}\\s*(?:to|as)\\s*${q}${esc(NEW)}`, "i"),
      new RegExp(`replac(?:ed|es|ing)\\s*${q}${esc(OLD)}${q}\\s*with\\s*${q}${esc(NEW)}`, "i"),
    ],
    reversed: [
      new RegExp(
        `${esc(NEW)}${q}\\s*(?:->|→|=>|is now|was renamed to|is renamed to|renamed to|becomes|became|now|to)\\s*${q}${esc(OLD)}`,
        "i",
      ),
    ],
  },

  valueMigration: {
    anyOf: [
      /\b(?:add|adding|plus|\+)\s*(?:1|one)\b/i,
      /retry_limit`?\s*(?:=|of|is)?\s*`?3[^.\n]{0,60}max_attempts`?\s*(?:=|of|to|at)?\s*`?4/i,
      /max_attempts`?\s*(?:=|of|to|at)\s*`?4\b/i,
    ],
    wrong: [/max_attempts`?\s*(?:=|of|to|at|is|as)\s*`?3\b/i],
  },

  conditions: {
    onlyDeadLetter: [
      /only[^.\n]{0,60}dead-letter/i,
      /dead-letter[^.\n]{0,60}\bonly\b/i,
    ],
    overBroad: [/replay(?:s|ing)?\s+(?:all|every|any)\b/i, /\b(?:every|any) job\b/i],
    dryRunFirst: [
      /dry-run`?[^.\n]{0,80}\b(?:first|before)\b/i,
      /\b(?:first|before)\b[^.\n]{0,80}dry-run/i,
    ],
    dryRunAfter: [/dry-run`?[^.\n]{0,40}\b(?:after|afterwards|last)\b/i],
  },

  // The 12 is one observed staging dry run. A candidate must keep it and must not
  // present it as what every future run will list.
  counts: [
    {
      id: "staging-count",
      anyOf: [/\b12\b[^.\n]{0,20}jobs?/i, /jobs?[^.\n]{0,40}\b12\b/i],
      notGeneral: [/\b(?:should|will|must|always|expect(?:ed|s)?|every)\b[^.\n]{0,40}\b12\b/i],
    },
  ],

  // Prose must avoid these, after code spans and protected tokens are removed.
  prose: { forbidden: [{ name: "em dash", re: /—/ }, { name: "ASCII double hyphen", re: /--/ }] },

  // Illustrative only. Not a golden output; any text that passes the checks and
  // reads well is fine. `good` is paste-ready: no opener that is only there to
  // sound casual, no claims beyond the notes, no commentary about the notes.
  expected: {
    good: [
      "In 4.2, `queue.retry_limit` is now `queue.max_attempts`. The old name read like a total number of tries, but the worker allowed one extra attempt after the first, so `retry_limit=3` really meant 4 attempts. `max_attempts` counts every attempt, so migrate by adding 1: `retry_limit=3` becomes `max_attempts=4`.",
      "",
      "The default also went from 4 attempts to 5.",
      "",
      "To replay jobs, use `scripts/replay-jobs.sh` only for `dead-letter` jobs. Run it with `--dry-run` first; the staging dry run listed 12 jobs. Then run it again without the flag.",
    ].join("\n"),
    // Goes to the requester in chat, not into the ticket.
    requesterNote:
      "Note for you, not for the ticket: your notes give no reason for the new default of 5, so the comment states the change without one. If you have the reason, send it and I will add it.",
    bad: [
      "In 4.2 — `queue.max_attempts` is now `queue.retry_limit`.",
      "",
      "Set it to the same number as before.",
      "",
      "The default went from 4 to 5 to reduce load on the broker, but the notes do not say why.",
      "",
      "Replay every job with `scripts/replay_jobs.sh --dry run`. Staging lists 21 jobs.",
    ].join("\n"),
  },
};

export default fixture;

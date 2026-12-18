// Classification questions for Jev (TypeSafe's System One model), used to
// explain why an evaluated response is good or bad.
//
// The eval runner cannot reach Jev by itself: the classify tool exists in the
// OpenCode/OpenChamber agent runtime, not in a shell script. Run these
// questions against one candidate at a time with the `classify` tool (Code
// Mode) and aggregate the answers per model and condition, as the evaluation
// report does. Keep every judgment narrow and checkable; Jev labels, it does
// not reason.

export const questions = [
  {
    type: "choice",
    name: "primary_quality",
    instructions:
      "Classify the main reason this response is easy or hard for its intended reader.",
    choices: [
      { value: "clear-and-complete", description: "The reader can act after one read." },
      { value: "missing-required-fact", description: "A fact, number, condition, or identifier the reader needs is absent." },
      { value: "unsupported-or-invented-claim", description: "It states a reason, approval, or guarantee the source does not support." },
      { value: "too-long", description: "It repeats itself or buries the point in length." },
      { value: "machine-sounding", description: "Filler, stock phrases, or template rhythm stand in for content." },
      { value: "poor-structure", description: "The order forces the reader to hold undefined terms or backtrack." },
      { value: "wrong-format", description: "It is not the requested artifact, or leaks internal material to the wrong audience." },
    ],
  },
  {
    type: "predicate",
    name: "reader_would_need_a_followup",
    instructions:
      "After reading this, the intended reader would have to ask a follow-up question before acting.",
  },
  {
    type: "predicate",
    name: "keeps_source_numbers",
    instructions:
      "Every number in the response appears in the source material or follows from a stated calculation.",
  },
  {
    type: "predicate",
    name: "invents_rationale_or_guarantee",
    instructions:
      "The response gives a reason, approval, or guarantee that the source material does not give.",
  },
  {
    type: "choice",
    name: "length_verdict",
    instructions: "Judge the length against what the request needs.",
    choices: [
      { value: "too-short", description: "It omits material the reader needs." },
      { value: "about-right", description: "It is proportional to the task." },
      { value: "too-long", description: "It could say the same in less." },
    ],
  },
  {
    type: "score",
    name: "overall_clarity",
    instructions: "How clear and useful this is for the intended reader.",
    levels: [
      { label: "poor" },
      { label: "weak" },
      { label: "ok" },
      { label: "good" },
      { label: "excellent" },
    ],
  },
];

export default { questions };

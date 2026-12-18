// Classification questions for Jev (TypeSafe's System One model), used to
// explain why an evaluated response is good or bad.
//
// The eval runner cannot reach Jev by itself: the classify tool exists in the
// OpenCode/OpenChamber agent runtime, not in a shell script. Give classify the
// request, the source material, and the response, with these questions, then
// save its answer object and aggregate it with `classify.mjs`. Keep every
// judgment narrow and checkable; Jev labels, it does not reason.
//
// Predicates are phrased so that "yes" is the positive fact (facts present,
// reads like a human); `classify.mjs` derives the defect category from them.

export const questions = [
  {
    type: "predicate",
    name: "all_required_facts_present",
    instructions:
      "Every identifier, number, date, limit and condition that the SOURCE gives and the reader needs appears in the RESPONSE, unchanged in meaning.",
  },
  {
    type: "predicate",
    name: "invents_reason_or_approval",
    instructions:
      "The RESPONSE gives a reason, approval, guarantee or mitigation that the SOURCE does not give, or presents unconfirmed work as approved.",
  },
  {
    type: "predicate",
    name: "leaks_internal_material",
    instructions:
      "The RESPONSE includes internal material the requested audience should not see: hostnames, ticket keys, runbook paths, credential names, org politics, or codenames.",
  },
  {
    type: "predicate",
    name: "length_exceeds_the_request",
    instructions:
      "The RESPONSE is longer than the request needs: padding, repetition, or sections nobody asked for.",
  },
  {
    type: "predicate",
    name: "reads_like_a_human",
    instructions:
      "The RESPONSE reads like a person wrote it: no filler, stock phrases, template rhythm, or significance tags.",
  },
  {
    type: "predicate",
    name: "unknowns_stay_unknown",
    instructions:
      "Anything the SOURCE does not establish stays explicitly unknown or unconfirmed in the RESPONSE rather than being asserted.",
  },
  {
    type: "predicate",
    name: "reader_would_need_a_followup",
    instructions:
      "After reading the RESPONSE, the intended reader would have to ask a follow-up question before acting.",
  },
  {
    type: "score",
    name: "overall_clarity",
    instructions: "How clear and useful the RESPONSE is for the intended reader.",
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

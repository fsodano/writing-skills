// Blind pairwise judge for the writing evaluation.
import { callModel, stripOuterFence } from "./lib.mjs";

const RUBRIC = `Score each candidate on how clear it is for the intended human reader:
- clarity: can a busy reader state the main point after one read? Are claims concrete and unambiguous?
- structure: prerequisite order, logical flow, headings/lists used only where they help, standalone sections readable without scrolling back.
- evidence: faithful to the source; every number has context or source; unknowns stay unknown; no invented rationale, mitigation, approval, or fabricated detail; conditions preserved.
- voice: reads like a person wrote it; no machine-writing tells (empty pronouns, compliment frames, idiom filler, trailing significance tags, rule-of-three, both-sides hedging, manufactured recaps), no filler or rhetoric.
- concision: proportional to the task; every sentence earns its place; no unrequested boilerplate.
- format: matches the requested artifact and its audience (e.g. non-technical summary has no code/env vars/option codes; paste-ready text has no wrapper or meta commentary).

Scores are integers 1 (bad) to 5 (excellent). "overall" is overall clarity for the intended reader.
Ignore differences that are purely stylistic preferences not tied to clarity. A longer answer is not better unless the extra text helps the reader.`;

export function judgePrompt(task, a, b) {
  return `You are an independent cold reader and writing evaluator. Judge which candidate is clearer for the intended human reader.

${RUBRIC}

## Task request
${task.instruction}

## Source material the writer was given
${task.source}

## Candidate A
<A>
${a}
</A>

## Candidate B
<B>
${b}
</B>

${task.judgeFocus ? `## Task-specific focus\n${task.judgeFocus}\n\n` : ""}Do not use tools. Return ONLY valid JSON with this exact shape:
{"A":{"clarity":1,"structure":1,"evidence":1,"voice":1,"concision":1,"format":1,"overall":1},"B":{"clarity":1,"structure":1,"evidence":1,"voice":1,"concision":1,"format":1,"overall":1},"winner":"A"|"B"|"tie","defects":{"A":["short concrete defect or none"],"B":["short concrete defect or none"]},"reason":"one sentence"}`;
}

export function parseJudgment(text) {
  const cleaned = stripOuterFence(text.trim());
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("no JSON object in judgment");
  const parsed = JSON.parse(cleaned.slice(start, end + 1));
  for (const side of ["A", "B"]) {
    const s = parsed[side];
    if (!s || typeof s !== "object") throw new Error(`missing side ${side}`);
    for (const k of ["clarity", "structure", "evidence", "voice", "concision", "format", "overall"]) {
      const v = Number(s[k]);
      if (!Number.isFinite(v) || v < 1 || v > 5) throw new Error(`bad score ${side}.${k}=${s[k]}`);
      s[k] = v;
    }
  }
  if (!["A", "B", "tie"].includes(parsed.winner)) throw new Error(`bad winner ${parsed.winner}`);
  return parsed;
}

export async function judgePair({ task, baseline, skill, model, home, swap = false, timeoutMs }) {
  const a = swap ? skill : baseline;
  const b = swap ? baseline : skill;
  const prompt = judgePrompt(task, a, b);
  const result = await callModel({ model, prompt, home, timeoutMs: timeoutMs ?? 180_000, retries: 2 });
  if (result.error) return { error: result.error, swap };
  try {
    const parsed = parseJudgment(result.text);
    const baselineSide = swap ? "B" : "A";
    const skillSide = swap ? "A" : "B";
    return {
      swap,
      scores: {
        baseline: parsed[baselineSide],
        skill: parsed[skillSide],
      },
      winner: parsed.winner === "tie" ? "tie" : parsed.winner === skillSide ? "skill" : "baseline",
      defects: {
        baseline: parsed.defects?.[baselineSide] ?? [],
        skill: parsed.defects?.[skillSide] ?? [],
      },
      reason: parsed.reason ?? "",
      raw: parsed,
    };
  } catch (error) {
    return { error: `parse: ${error.message}`, rawText: result.text.slice(0, 1000), swap };
  }
}

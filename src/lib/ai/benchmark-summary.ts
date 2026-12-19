import { checkOutput, type Completion, type Sample } from "./playground";

type BenchmarkTrial = {
  expected?: Sample["expected"];
  choices?: string[];
  result?: Pick<Completion, "content" | "truncated" | "totalMs" | "loadMs">;
  error?: string;
};

type Score = {
  outcome: "matched" | "wrong" | "abstained" | "invalid" | "failed" | "pending";
  label: string;
};

export function scoreTrial({ expected, choices, result, error }: BenchmarkTrial): Score {
  if (error) return { outcome: "failed", label: "Failed" };
  if (!result) return { outcome: "pending", label: "Waiting" };
  if (result.truncated) return { outcome: "invalid", label: "Output limit reached" };
  if (!result.content) return { outcome: "invalid", label: "No text returned" };

  if (!choices) {
    const checked = checkOutput(result.content, expected);
    if (!checked.valid) return { outcome: "invalid", label: "Invalid JSON" };
    return checked.matches ? { outcome: "matched", label: "Match" } : { outcome: "wrong", label: "Mismatch" };
  }

  let value;
  try {
    value = JSON.parse(result.content);
  } catch {
    return { outcome: "invalid", label: "Invalid JSON" };
  }
  if (!value || typeof value.category !== "string" || Object.keys(value).length !== 1) {
    return { outcome: "invalid", label: "Expected only a category field" };
  }
  if (value.category === "REVIEW") {
    return expected?.category === "REVIEW"
      ? { outcome: "matched", label: "Match · review needed" }
      : { outcome: "abstained", label: "Abstained" };
  }
  if (!choices.includes(value.category)) return { outcome: "invalid", label: "Unknown category" };
  return value.category === expected?.category
    ? { outcome: "matched", label: "Match" }
    : { outcome: "wrong", label: "Wrong category" };
}

export function summarizeTrials(trials: BenchmarkTrial[]) {
  const counts = { completed: 0, matched: 0, wrong: 0, abstained: 0, invalid: 0, failed: 0 };
  const times: number[] = [];
  for (const trial of trials) {
    const { outcome } = scoreTrial(trial);
    if (outcome === "pending") continue;
    counts.completed++;
    counts[outcome]++;
    if (trial.result) times.push(Math.max(0, trial.result.totalMs - trial.result.loadMs));
  }
  times.sort((a, b) => a - b);
  const middle = Math.floor(times.length / 2);
  const medianMs = !times.length ? null : times.length % 2 ? times[middle] : (times[middle - 1] + times[middle]) / 2;
  return { ...counts, medianMs };
}

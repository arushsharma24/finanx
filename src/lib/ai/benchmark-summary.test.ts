import { describe, expect, it } from "vitest";

import { scoreTrial, summarizeTrials } from "./benchmark-summary";

const sample = { expected: { category: "Food › Delivery" }, choices: ["Food › Delivery", "Food › Groceries"] };
const result = { content: JSON.stringify(sample.expected), truncated: false, totalMs: 800, loadMs: 300 };

describe("benchmark scoring", () => {
  it("counts expected reviews as matches and separates unnecessary referrals from guesses", () => {
    const review = { category: "REVIEW" };
    const referral = { ...result, content: JSON.stringify(review) };
    expect(scoreTrial({ ...sample, result: referral }).outcome).toBe("abstained");
    expect(scoreTrial({ ...sample, expected: review, result: referral }).outcome).toBe("matched");
    expect(scoreTrial({ ...sample, expected: review, result }).outcome).toBe("wrong");
  });

  it.each(["{", "null", "[]", '{"category":42}', '{"category":"Food › Delivery","extra":1}', '{"category":"Food"}'])(
    "rejects malformed or unlisted output %s", (content) => {
      expect(scoreTrial({ ...sample, result: { ...result, content } }).outcome).toBe("invalid");
    }
  );

  it("counts completed trials only and subtracts each response's load before taking the median", () => {
    const summary = summarizeTrials([
      sample,
      { ...sample, result },
      { ...sample, result: { ...result, truncated: true, totalMs: 1100 } },
      { ...sample, error: "Offline" }
    ]);
    expect(summary).toEqual({ completed: 3, matched: 1, wrong: 0, abstained: 0, invalid: 1, failed: 1, medianMs: 650 });
    expect(summarizeTrials([sample]).medianMs).toBeNull();
  });

  it("keeps field matching for non-category benchmarks", () => {
    const trial = { expected: { type: "refund" }, result: { ...result, content: '{"type":"refund","extra":1}' } };
    expect(summarizeTrials([trial])).toMatchObject({ matched: 1, medianMs: 500 });
  });
});

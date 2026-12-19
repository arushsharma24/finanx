import { expect, it } from "vitest";

import { sumContributions, type Contribution } from "./contributions";
import { spendingPatterns } from "./spending-patterns";

const month = (period: string, contributions: Contribution[], state = "Reviewed") =>
  ({ month: period, contributions, metrics: { spent: { state } } });

function expense(paise: number, categoryId: string | null = "food", oneOff = false): Contribution {
  return {
    id: String(paise), label: "Purchase", date: new Date(), month: "2026-11", source: "transaction", type: "expense",
    categoryId, metric: "spent", paise, originalPaise: paise, oneOff, card: false, reason: "Recorded expense"
  };
}

it("shows a spending spike while the one-off remains in actual spending", () => {
  const prior = [
    month("2026-07", [expense(100000), expense(500000, "food", true)]),
    month("2026-08", [expense(130000)]),
    month("2026-09", [expense(120000)]),
    month("2026-10", [expense(999999)], "Partial")
  ];
  const current = month("2026-11", [expense(130000), expense(500000, "food", true)], "Partial");
  const patterns = spendingPatterns(current, prior, ["food"]);
  expect(patterns).toMatchObject({ actual: 630000, oneOff: 500000, recurring: 130000, baseline: 120000 });
  expect(sumContributions(current.contributions).spent).toBe(630000);
  expect(patterns.categoryBenchmarks.get("food")).toBe(120000);
  expect(patterns.largest[0].paise).toBe(500000);
});

it("waits for three reviews and hides per-category typical values when spending is mostly unlabelled", () => {
  const prior = ["2026-08", "2026-09", "2026-10"].map((period) => month(period, [expense(1000), expense(9000, null)]));
  const current = month("2026-11", [expense(1000), expense(5000, null)]);
  expect(spendingPatterns(current, prior.slice(0, 2), ["food"]).baseline).toBeNull();
  const result = spendingPatterns(current, prior, ["food"]);
  expect(result.baseline).toBe(10000);
  expect(result.categoryBenchmarks.size).toBe(0);
  expect(result.unlabelled).toBe(5000);
});

it("uses a linked one-off split settlement in the net one-off impact", () => {
  const settlement = { ...expense(-2000, "food", true), type: "split_settlement" as const };
  const result = spendingPatterns(month("2026-11", [expense(10000, "food", true), settlement]), [], []);
  expect(result).toMatchObject({ actual: 8000, oneOff: 8000, recurring: 0 });
});

it("computes parent medians from monthly net totals, including direct spending and excluding one-offs", () => {
  const categories = [{ id: "food" }, { id: "friends", parentCategoryId: "food" }, { id: "family", parentCategoryId: "food" }];
  const prior = [
    month("2026-07", [expense(1000), expense(3000, "friends"), expense(6000, "family")]),
    month("2026-08", [expense(1000), expense(1000, "friends"), expense(5000, "family"), expense(4000, "friends", true)]),
    month("2026-09", [expense(1000), expense(5000, "friends"), expense(-1000, "friends"), expense(1000, "family")])
  ];
  const result = spendingPatterns(month("2026-10", [expense(1000)]), prior, categories);
  expect(result.categoryBenchmarks.get("food")).toBe(7000);
  expect(result.categoryBenchmarks.get("friends")).toBe(3000);
  expect(result.categoryBenchmarks.get("family")).toBe(5000);
});

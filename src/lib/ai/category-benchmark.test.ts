import { expect, it } from "vitest";

import { spendingPaths } from "@/lib/finance/spending-categories";

import { categoryBenchmark } from "./category-benchmark";
import { maxPromptBytes } from "./playground";

const groceries = { path: "Groceries › Online groceries", name: "Online groceries" };
const custom = { path: 'Pets › Vet "clinic"', name: 'Vet "clinic"' };

it("uses every active path plus REVIEW in each prompt, including custom categories", () => {
  const { cases, skipped, error } = categoryBenchmark([groceries, custom]);
  expect(error).toBe("");
  expect(skipped).toBe(11);
  expect(cases).toHaveLength(7);
  for (const sample of cases) {
    expect(sample.prompt).toContain(JSON.stringify([groceries.path, custom.path, "REVIEW"]));
    expect(sample.choices).toEqual([groceries.path, custom.path]);
  }
  expect(cases[0].expected.category).toBe(groceries.path);
  expect(cases.slice(1).every((item) => item.expected.category === "REVIEW")).toBe(true);
});

it("matches full paths when siblings in different groups share a name", () => {
  const { cases, skipped } = categoryBenchmark([groceries, { ...groceries, path: "Home › Online groceries" }]);
  expect(skipped).toBe(11);
  expect(cases[0].expected.category).toBe(groceries.path);
  expect(cases[0].choices).toHaveLength(2);
});

it("disables the suite instead of silently dropping labels or truncating prompts", () => {
  for (const items of [[], [custom, custom], [{ name: "REVIEW", path: "REVIEW" }], [{ ...custom, path: "₹".repeat(maxPromptBytes / 2) }]]) {
    const result = categoryBenchmark(items);
    expect(result.error).toBeTruthy();
    expect(result.cases).toHaveLength(0);
  }
});

it("keeps additional checks separate and scores against the active path", () => {
  const clothing = { name: "Shopping / Clothes", path: "Shopping › Clothing" };
  const { cases } = categoryBenchmark([clothing], true);
  expect(cases.map(({ expected }) => expected.category)).toEqual([clothing.path, "REVIEW", "REVIEW"]);
});

it("can test the full catalog including parents, gift recipients and repayments", () => {
  const choices = spendingPaths.map((path) => ({ name: path, path }));
  const { cases, skipped, error } = categoryBenchmark(choices);
  expect({ skipped, error }).toEqual({ skipped: 0, error: "" });
  expect(cases).toHaveLength(18);
  expect(cases.find((item) => item.title === "Rent share received")?.prompt).toContain('"direction":"inflow"');
  const results = Object.fromEntries(cases.map(({ title, expected }) => [title, expected.category]));
  expect(results).toMatchObject({
    "Dining in person": "Dining", "Lunch with friends": "Dining › Friends", Date: "Dining › Girlfriend",
    "Shared gift": "Gifts › Family", "Rent share received": "REVIEW", "Family contribution": "REVIEW"
  });
  expect(categoryBenchmark(choices, true).cases).toHaveLength(6);
});

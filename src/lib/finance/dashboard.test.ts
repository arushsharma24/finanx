import { expect, it } from "vitest";

import { assessMetricCoverage, dashboardMonths, summarizeDashboard, type DashboardMonth } from "./dashboard";

it("keeps uncovered months in the five-year view and stops at the current month", () => {
  const months = dashboardMonths("history", "2026-04", "2026-06");

  expect(months).toHaveLength(54);
  expect(months[0]).toBe("2022-01");
  expect(months.at(-1)).toBe("2026-06");
  expect(dashboardMonths("year", "2025-04", "2026-06")).toHaveLength(12);
});

it("allows a reviewed bank-only investment while a missing card affects spending", () => {
  const bank = { id: "bank", name: "Bank", tracked: true, roles: ["earned", "spent", "invested"], status: "reviewed" } as const;
  const card = { id: "card", name: "Card", tracked: true, roles: ["spent"], status: "missing" } as const;
  const sources = [{ ...bank, roles: [...bank.roles] }, { ...card, roles: [...card.roles] }];
  const metrics = assessMetricCoverage(sources, [], [], true);
  expect(metrics).toMatchObject({
    earned: { state: "Reviewed" },
    spent: { state: "Partial", gaps: ["Card"] },
    invested: { state: "Reviewed" }
  });
  expect(assessMetricCoverage(sources, [], ["spent"], true).earned.state).toBe("Reviewed");
  expect(assessMetricCoverage(sources, [], ["earned"], true).earned.state).toBe("Partial");
});

it("separates confirmed zero, missing records, and partial aggregates by metric", () => {
  const missing: DashboardMonth = {
    month: "2026-03", earned: 0, spent: 0, invested: 0, withdrawn: 0,
    metrics: assessMetricCoverage([], [], [], true), sources: [], contributions: []
  };
  const metrics = assessMetricCoverage([
    { id: "bank", name: "Bank", tracked: true, roles: ["earned", "spent", "invested"], status: "reviewed" }
  ], [], [], true);
  const reviewed = { ...missing, month: "2026-04", metrics };

  expect(summarizeDashboard([missing])).toMatchObject({ earned: null, spent: null, invested: null });
  expect(summarizeDashboard([reviewed])).toMatchObject({ earned: 0, spent: 0, invested: 0, states: { earned: { state: "Reviewed" } } });
  expect(summarizeDashboard([missing, {
    ...reviewed, earned: 6000, spent: 2000, invested: 3000, withdrawn: 1000
  }])).toMatchObject({
    earned: 6000, spent: 2000, invested: 3000, withdrawn: 1000,
    states: { earned: { state: "Partial", covered: 1 }, invested: { state: "Partial", covered: 1 } }
  });
});

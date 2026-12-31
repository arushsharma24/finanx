import { expect, it } from "vitest";

import type { Contribution } from "./contributions";
import type { SourceEvidence } from "./import-coverage";
import { compareMonths, rankedGroups } from "./month-comparison";

const bank: SourceEvidence = { id: "bank", name: "Bank", tracked: true, roles: ["earned"], status: "reviewed" };
const side: SourceEvidence = { id: "side", name: "Side account", tracked: true, roles: ["earned"], status: "unreviewed" };
const income = (label: string, paise: number, accountId = "bank"): Contribution => ({
  label, paise, accountId, id: label, source: "transaction", metric: "earned", date: new Date(), month: "",
  card: false, reason: "Income", originalPaise: paise
});

it("reconciles October and November, including an income group that disappeared", () => {
  const prior = { sources: [bank], contributions: [income("Salary", 23238100), income("UPI transfer", 5446134), income("Interest paid", 181400)] };
  const current = { sources: [bank, side], contributions: [income("Salary", 23238100), income("UPI transfer", 1664939), income("Other", 274861, "side")] };
  const recorded = compareMonths(current, prior, "earned", "recorded");
  expect(recorded.change).toBe(-3687734);
  expect(recorded.groups.map(({ change }) => change).reduce((total, change) => total + change, 0)).toBe(recorded.change);
  expect(recorded.groups).toContainEqual({ label: "Salary", current: 23238100, prior: 23238100, change: 0 });
  expect(recorded.groups).toContainEqual({ label: "Interest", current: 0, prior: 181400, change: -181400 });
  expect(recorded.missingPrior).toEqual(["Side account"]);
  const same = compareMonths(current, prior, "earned", "same");
  expect(same.omitted).toEqual(["Side account"]);
  expect(same.change).toBe(-3962595);
  expect(compareMonths(current, { sources: [], contributions: [] }, "earned", "recorded").available).toBe(false);
});

it("ranks groups by net impact while preserving refunds, bonuses and withdrawals", () => {
  const rows: Contribution[] = [
    income("Payroll", 500), income("Salary bonus", 80),
    { ...income("Lunch", 300), category: "Food", metric: "spent" },
    { ...income("Refund", -250), category: "Food", metric: "spent" },
    { ...income("Rent", 100), category: "Housing", metric: "spent" },
    { ...income("Zerodha", 150), metric: "invested" },
    { ...income("Withdrawal", -25), destination: "Zerodha", metric: "invested" }
  ];
  expect(rankedGroups(rows, "earned")).toEqual([["Salary", 500], ["Bonus", 80]]);
  expect(rankedGroups(rows, "spent")).toEqual([["Housing", 100], ["Food", 50]]);
  expect(rankedGroups(rows, "invested")).toEqual([["Indian stocks · Zerodha", 125]]);
});

it("groups dividend credits by their original narration and compares them across months", () => {
  const prior = { sources: [bank], contributions: [income("NEFT Dividend FY 2026", 100)] };
  const current = { sources: [bank], contributions: [
    { ...income("Company payout", 250), description: "CEMTEX DEP ACHCR Example Co FIN DIV 123" },
    { ...income("CEMTEX DEP ACHCR Example Co", 25), category: "Dividends" },
    income("NEFT Interim Dividend", 50),
    income("NEFT Division Services", 400),
    { ...income("Dividend reversal", 900), metric: "spent" as const }
  ] };
  expect(rankedGroups(current.contributions, "earned")).toEqual([["Bank credits", 400], ["Dividends", 325]]);
  expect(compareMonths(current, prior, "earned", "recorded").groups)
    .toContainEqual({ label: "Dividends", current: 325, prior: 100, change: 225 });
});

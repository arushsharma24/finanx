import { expect, it } from "vitest";

import { statementRefundHints } from "./refund-candidates";

const purchase = {
  date: "2026-11-28", amount: 230, direction: "outflow", type: "expense",
  rawDescription: "CAFE 12345678", normalizedDescription: "cafe 12345678"
} as const;
const credit = {
  date: "2026-12-03", amount: 230, direction: "inflow", type: "unknown",
  rawDescription: "REVERSAL 12345678", normalizedDescription: "reversal 12345678"
} as const;

it("finds likely refunds in the statement and ledger and prefers reference matches", () => {
  const sameAmount = { ...purchase, rawDescription: "Bus ticket", normalizedDescription: "bus ticket" };
  expect(statementRefundHints([credit, sameAmount], [purchase])).toMatchObject([
    { count: 1, matches: [{ evidence: "matching reference", purchase: purchase.rawDescription }] }
  ]);
  expect(statementRefundHints([credit, purchase], [])).toMatchObject([
    { count: 1, matches: [{ evidence: "matching reference" }] }
  ]);
  expect(statementRefundHints([credit], [sameAmount])).toMatchObject([
    { count: 1, matches: [{ evidence: "matching amount only" }] }
  ]);
});

it("skips repayments, settlements and credits outside the date or amount window", () => {
  expect(statementRefundHints([
    { ...credit, normalizedDescription: "payment received" },
    { ...credit, type: "split_settlement" },
    { ...credit, date: "2026-11-27" },
    { ...credit, date: "2027-01-01" },
    { ...credit, amount: 230.01 }
  ], [purchase])).toEqual([]);
});

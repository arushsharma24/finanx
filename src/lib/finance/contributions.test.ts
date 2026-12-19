import { Prisma, type TransactionType } from "@prisma/client";
import { describe, expect, it } from "vitest";

import { computeContributions, sumContributions, toPaise } from "./contributions";
import { createMonthPeriod } from "./period";
import { computeCategorySpend, computeMonthlySummary } from "./reporting";
import { findTypeConflicts, projectTypeChanges } from "./type-review";
import type { SummaryInput, TransactionWithRelations } from "./types";

const period = createMonthPeriod("2026-11");
function row(id: string, amount: string, type: TransactionType, fields: Partial<TransactionWithRelations> = {}) {
  return {
    id, amount: new Prisma.Decimal(amount), type, date: new Date("2026-11-10"),
    direction: "outflow", account: { type: "bank_account", name: "Bank" },
    normalizedDescription: "", ...fields
  } as TransactionWithRelations;
}

describe("monthly contributions", () => {
  it("reconciles the November proposals without rewriting the source records", () => {
    const repayments = ["6396.50", "15349", "28981"].flatMap((amount, index) => [
      row(`bank-${index}`, amount, "expense", { normalizedDescription: "cc autopay" }),
      row(`card-${index}`, amount, "transfer", {
        direction: "inflow", normalizedDescription: "autopay thank you",
        account: { type: "credit_card", name: "Card" } as TransactionWithRelations["account"],
        date: new Date(index === 0 ? "2026-12-02" : "2026-11-11")
      })
    ]);
    repayments[0].date = new Date("2026-11-30");
    const investments = ["8000", "19836.23", "20000"].map((amount, index) => row(`investment-${index}`, amount, "expense", {
      category: { name: "Investments" } as TransactionWithRelations["category"], confidence: "manual"
    }));
    const input: SummaryInput = {
      transactions: [...repayments.filter((row) => row.date <= period.endDate), ...investments,
        row("other", "235176.41", "expense"),
        row("refund", "4.50", "refund", { direction: "inflow" }),
        row("income", "251842.61", "income", { direction: "inflow" })
      ],
      monthlyAdjustments: [], sharedAdjustments: []
    };
    const before = sumContributions(computeContributions(input));
    expect(before).toEqual({ earned: 25184261, spent: 33373464, invested: 0, reimbursed: 0 });

    const candidates = findTypeConflicts([...repayments, ...investments], "2026-11");
    expect(candidates).toHaveLength(6);
    const edits = new Map(candidates.flatMap(({ edits }) => edits.map(({ row, type }) => [row.id, {
      type, investmentDestination: null
    }])));
    const proposed = projectTypeChanges(input, edits);
    const after = sumContributions(computeContributions(proposed));
    expect(after).toEqual({ earned: 25184261, spent: 23517191, invested: 4783623, reimbursed: 0 });
    expect(computeMonthlySummary(proposed, period)).toMatchObject({
      earnedTotal: 251842.61, expenseTotal: 235171.91, investmentTotal: 47836.23
    });
    expect(computeCategorySpend(proposed, []).reduce((sum, row) => sum + toPaise(row.amount), 0)).toBe(after.spent);
    expect(sumContributions(computeContributions(input))).toEqual(before);
  });

  it("preserves summary-only totals and exposes source and category differences", () => {
    const april = createMonthPeriod("2026-04");
    const input: SummaryInput = {
      transactions: [], sharedAdjustments: [],
      monthlyAdjustments: [
        { view: "summary", label: "Expenses", amount: new Prisma.Decimal("86161.42") },
        { view: "category", label: "Rent", amount: new Prisma.Decimal("18000") },
        { view: "source", label: "Card", amount: new Prisma.Decimal("47027.42") }
      ].map((item, index) => ({
        ...item, id: String(index), monthStart: april.startDate, monthEnd: april.endDate,
        direction: "outflow", transactionType: "expense", categoryId: null, accountId: null,
        notes: null, createdAt: april.startDate, updatedAt: april.startDate
      })) as SummaryInput["monthlyAdjustments"]
    };
    expect(sumContributions(computeContributions(input)).spent).toBe(8616142);
    expect(computeMonthlySummary(input, april)).toMatchObject({ expenseTotal: 86161.42, sourceReconciliation: 39134 });
    expect(computeCategorySpend(input, []).find((item) => item.categoryId === "summary-reconciliation")?.amount).toBe(68161.42);
  });

  it("keeps contradictory expense and refund directions out of Spent", () => {
    const input = {
      transactions: [row("credit", "238", "expense", { direction: "inflow" }), row("debit", "8", "refund")],
      monthlyAdjustments: [], sharedAdjustments: []
    };
    expect(sumContributions(computeContributions(input)).spent).toBe(0);
  });
});

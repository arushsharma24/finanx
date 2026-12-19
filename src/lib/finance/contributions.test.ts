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
  it("nets multiple repayments against rent without earning income or deducting a personal share twice", () => {
    const rent = row("rent", "35000", "expense", { categoryId: "rent", personalShareAmount: null });
    const repayments = ["12000", "5500"].map((amount, i) => row("share-" + i, amount, "split_settlement", {
      direction: "inflow", settledExpenseId: rent.id, settledExpense: rent
    }));
    const input = { transactions: [rent, ...repayments], sharedAdjustments: [], monthlyAdjustments: [] };
    const categories = [{ id: "rent", name: "Rent", expectedMonthlyAmount: null }];
    expect(computeMonthlySummary(input, period)).toMatchObject({
      earnedTotal: 0, expenseTotal: 17500, reimbursementTotal: 0, splitSettlementTotal: 17500
    });
    expect(computeCategorySpend(input, categories)).toMatchObject([{ categoryId: "rent", amount: 17500 }]);

    rent.isShared = true;
    rent.personalShareAmount = new Prisma.Decimal(17500);
    expect(computeMonthlySummary(input, period)).toMatchObject({
      earnedTotal: 0, expenseTotal: 17500, splitSettlementTotal: 0
    });
  });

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

describe("transfer review", () => {
  const debit = row("out", "400", "expense", { accountId: "a", normalizedDescription: "upi ref 123456789012", date: new Date("2026-11-30") });
  const credit = row("in", "400", "income", { accountId: "b", normalizedDescription: "upi 123456789012", direction: "inflow", date: new Date("2026-12-01") });

  it("proposes both legs across month boundaries and respects link and rejection decisions", () => {
    for (const month of ["2026-11", "2026-12"]) {
      const [pair] = findTypeConflicts([debit, credit], month);
      expect(pair.id).toBe("self:out");
      expect(pair.edits.map((edit) => edit.type)).toEqual(["transfer", "transfer"]);
      expect(findTypeConflicts([debit, credit], month, { linked: new Set(), rejected: new Set([pair.repayment!.signature]) })).toEqual([]);
      expect(findTypeConflicts([debit, credit], month, { linked: new Set(["in"]), rejected: new Set() })).toEqual([]);
    }
  });

  it("does not assume equal amounts, ambiguous matches or investment deposits are transfers", () => {
    for (const changes of [
      { accountId: "a" }, { normalizedDescription: "upi 222222222222" }, { date: new Date("2026-12-10") },
      { typeDecision: "manual" }, { type: "investment" as const }
    ]) expect(findTypeConflicts([debit, { ...credit, ...changes }], "2026-11")).toEqual([]);
    expect(findTypeConflicts([debit, credit, { ...credit, id: "other" }], "2026-11")).toEqual([]);
  });

  it("counts outbound transfers once and excludes both sides from all headlines", () => {
    const transactions = [debit, credit].map((entry) => ({ ...entry, type: "transfer" as const, date: debit.date }));
    expect(computeMonthlySummary({ transactions, sharedAdjustments: [], monthlyAdjustments: [] }, period))
      .toMatchObject({ transferTotal: 400, earnedTotal: 0, expenseTotal: 0, investmentTotal: 0, leftover: 0 });
  });
});

it("suggests recurring fund debits for review while respecting manual decisions", () => {
  const debit = row("sip", "450", "expense", { normalizedDescription: "ach d tp ach nippon ind mf" });
  const proposals = findTypeConflicts([debit, { ...debit, id: "manual", typeDecision: "manual" }], "2026-11");
  expect(proposals.map((item) => item.id)).toEqual(["investment:sip"]);
  expect(debit.type).toBe("expense");
});

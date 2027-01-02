import {
  AccountType,
  MonthlyAdjustmentView,
  Prisma,
  SharedAdjustmentType,
  TransactionDirection,
  TransactionType
} from "@prisma/client";
import { describe, expect, it } from "vitest";

import { buildTransactionFingerprint, computeCategorySpend, computeMonthlySummary, detectDuplicate, generateMonthlyInsights, type TransactionWithRelations } from "@/lib/finance";

const period = {
  startDate: new Date("2026-04-01T00:00:00.000Z"),
  endDate: new Date("2026-04-30T23:59:59.999Z"),
  label: "April 2026"
};

const dec = (value: number) => new Prisma.Decimal(value);

describe("finance reporting", () => {
  it("treats credit card expenses as spend and bill payments as transfers", () => {
    const summary = computeMonthlySummary(
      {
        transactions: [
          {
            id: "tx1",
            date: new Date("2026-04-03"),
            amount: dec(1500),
            direction: TransactionDirection.outflow,
            accountId: "cc1",
            account: {
              id: "cc1",
              name: "Card",
              type: AccountType.credit_card,
              institution: null,
              last4: null,
              active: true,
              coverageRoles: null,
              trackedFromMonth: null,
              trackedThroughMonth: null,
              notes: null,
              createdAt: new Date(),
              updatedAt: new Date()
            },
            merchantName: "ZOMATO",
            displayName: null,
            rawDescription: "ZOMATO ORDER",
            normalizedDescription: "zomato order",
            type: TransactionType.expense,
            categoryId: "food",
            category: {
              id: "food",
              name: "Food Delivery",
              parentCategoryId: null,
              transactionType: TransactionType.expense,
              icon: null,
              color: null,
              expectedMonthlyAmount: null,
              active: true,
              createdAt: new Date(),
              updatedAt: new Date()
            },
            subcategory: null,
            confidence: "high",
            isShared: false,
            splitwiseGroup: null,
            personalShareAmount: null,
            excludeFromSpending: false,
            excludeReason: null,
            sourceFileId: null,
            settledExpenseId: null,
            notes: null,
            createdAt: new Date(),
            updatedAt: new Date()
          },
          {
            id: "tx2",
            date: new Date("2026-04-05"),
            amount: dec(1500),
            direction: TransactionDirection.outflow,
            accountId: "bank1",
            account: {
              id: "bank1",
              name: "Bank",
              type: AccountType.bank_account,
              institution: null,
              last4: null,
              active: true,
              coverageRoles: null,
              trackedFromMonth: null,
              trackedThroughMonth: null,
              notes: null,
              createdAt: new Date(),
              updatedAt: new Date()
            },
            merchantName: "HDFC",
            displayName: null,
            rawDescription: "CREDIT CARD PAYMENT",
            normalizedDescription: "credit card payment",
            type: TransactionType.transfer,
            categoryId: null,
            category: null,
            subcategory: null,
            confidence: "high",
            isShared: false,
            splitwiseGroup: null,
            personalShareAmount: null,
            excludeFromSpending: false,
            excludeReason: null,
            sourceFileId: null,
            settledExpenseId: null,
            notes: null,
            createdAt: new Date(),
            updatedAt: new Date()
          }
        ],
        sharedAdjustments: [],
        monthlyAdjustments: [
          {
            id: "income",
            monthStart: period.startDate,
            monthEnd: period.endDate,
            view: MonthlyAdjustmentView.summary,
            label: "Salary",
            amount: dec(10000),
            direction: TransactionDirection.inflow,
            transactionType: TransactionType.income,
            categoryId: null,
            accountId: null,
            notes: null,
            createdAt: new Date(),
            updatedAt: new Date()
          }
        ]
      },
      period
    );

    expect(summary.expenseTotal).toBe(1500);
    expect(summary.transferTotal).toBe(1500);
    expect(summary.creditCardSpend).toBe(1500);
  });

  it("applies shared reductions to personal expense analytics", () => {
    const summary = computeMonthlySummary(
      {
        transactions: [],
        sharedAdjustments: [
          {
            id: "shared-1",
            monthStart: period.startDate,
            monthEnd: period.endDate,
            categoryId: "groceries",
            description: "Partner owes me",
            amount: dec(2000),
            adjustmentType: SharedAdjustmentType.reduce_expense,
            notes: null,
            createdAt: new Date(),
            updatedAt: new Date()
          }
        ],
        monthlyAdjustments: [
          {
            id: "expense",
            monthStart: period.startDate,
            monthEnd: period.endDate,
            view: MonthlyAdjustmentView.summary,
            label: "Expenses",
            amount: dec(8000),
            direction: TransactionDirection.outflow,
            transactionType: TransactionType.expense,
            categoryId: null,
            accountId: null,
            notes: null,
            createdAt: new Date(),
            updatedAt: new Date()
          }
        ]
      },
      period
    );

    expect(summary.expenseTotal).toBe(6000);
    expect(summary.sharedAdjustmentTotal).toBe(-2000);
  });

  it("allocates a linked split settlement to its original card and category", () => {
    const settlement = {
      date: new Date("2026-04-05"),
      type: TransactionType.split_settlement,
      amount: dec(500),
      direction: TransactionDirection.inflow,
      account: { type: AccountType.bank_account },
      settledExpense: {
        type: TransactionType.expense,
        categoryId: "dining",
        isShared: false,
        personalShareAmount: null,
        excludeFromSpending: false,
        account: { type: AccountType.credit_card }
      }
    } as TransactionWithRelations;
    const input = { transactions: [settlement], sharedAdjustments: [], monthlyAdjustments: [] };
    const summary = computeMonthlySummary(input, period);
    expect(summary.incomeTotal).toBe(0);
    expect(summary.expenseTotal).toBe(-500);
    expect(summary.creditCardSpend).toBe(-500);
    expect(summary.upiBankSpend).toBe(0);
    expect(computeCategorySpend(input, [{ id: "dining", name: "Dining", expectedMonthlyAmount: 0 }])[0].amount).toBe(-500);

    settlement.settledExpense!.isShared = true;
    settlement.settledExpense!.personalShareAmount = dec(250);
    expect(computeMonthlySummary(input, period).expenseTotal).toBe(0);
  });

  it("combines category adjustments with transaction-level spending", () => {
    const rows = computeCategorySpend(
      {
        transactions: [
          {
            id: "tx3",
            date: new Date("2026-04-06"),
            amount: dec(2200),
            direction: TransactionDirection.outflow,
            accountId: "bank1",
            account: {
              id: "bank1",
              name: "Bank",
              type: AccountType.bank_account,
              institution: null,
              last4: null,
              active: true,
              coverageRoles: null,
              trackedFromMonth: null,
              trackedThroughMonth: null,
              notes: null,
              createdAt: new Date(),
              updatedAt: new Date()
            },
            merchantName: "Blinkit",
            displayName: null,
            rawDescription: "BLINKIT",
            normalizedDescription: "blinkit",
            type: TransactionType.expense,
            categoryId: "groceries",
            category: {
              id: "groceries",
              name: "Groceries",
              parentCategoryId: null,
              transactionType: TransactionType.expense,
              icon: null,
              color: null,
              expectedMonthlyAmount: null,
              active: true,
              createdAt: new Date(),
              updatedAt: new Date()
            },
            subcategory: null,
            confidence: "high",
            isShared: true,
            splitwiseGroup: null,
            personalShareAmount: dec(1200),
            excludeFromSpending: false,
            excludeReason: null,
            sourceFileId: null,
            settledExpenseId: null,
            notes: null,
            createdAt: new Date(),
            updatedAt: new Date()
          }
        ],
        sharedAdjustments: [],
        monthlyAdjustments: [
          {
            id: "cat-1",
            monthStart: period.startDate,
            monthEnd: period.endDate,
            view: MonthlyAdjustmentView.category,
            label: "Rent",
            amount: dec(18000),
            direction: TransactionDirection.outflow,
            transactionType: TransactionType.expense,
            categoryId: "rent",
            accountId: null,
            notes: null,
            createdAt: new Date(),
            updatedAt: new Date()
          }
        ]
      },
      [
        { id: "groceries", name: "Groceries", expectedMonthlyAmount: 8000 },
        { id: "rent", name: "Housing / Rent", expectedMonthlyAmount: 18000 }
      ]
    );

    expect(rows.find((row) => row.categoryId === "groceries")?.amount).toBe(1200);
    expect(rows.find((row) => row.categoryId === "rent")?.amount).toBe(18000);
  });

  it("detects duplicates using account, date, amount, and normalized description", () => {
    const fingerprint = buildTransactionFingerprint({
      accountId: "acc1",
      amount: 123.45,
      date: new Date("2026-04-01"),
      normalizedDescription: "zomato ltd bangalore"
    });

    expect(
      detectDuplicate(
        {
          accountId: "acc1",
          amount: 123.45,
          date: new Date("2026-04-01"),
          normalizedDescription: "zomato ltd bangalore"
        },
        new Set([fingerprint])
      )
    ).toBe(true);
  });
});

describe("category hierarchy", () => {
  const categories = [
    { id: "friends", name: "Friends", parentCategoryId: "dining", expectedMonthlyAmount: 500 },
    { id: "family", name: "Family", parentCategoryId: "dining", expectedMonthlyAmount: null },
    { id: "dining", name: "Dining", expectedMonthlyAmount: 1000 },
    { id: "gifts", name: "Gifts", expectedMonthlyAmount: null },
    { id: "friend-gift", name: "Friends", parentCategoryId: "gifts", expectedMonthlyAmount: 200 }
  ];
  function expense(categoryId: string, amount: number, card = false) {
    return {
      id: categoryId, date: period.startDate, amount: dec(amount), categoryId, direction: "outflow", type: "expense",
      account: { type: card ? "credit_card" : "bank_account" }
    } as TransactionWithRelations;
  }

  it("rolls up direct, child and linked repayment amounts once while keeping separate targets", () => {
    const meal = expense("friends", 2400, true);
    const credit = {
      ...expense("friend-gift", 1600), direction: "inflow", type: "split_settlement", settledExpense: meal
    } as TransactionWithRelations;
    const input = {
      transactions: [meal, credit, expense("dining", 120.25), expense("family", 200), expense("friend-gift", 350)],
      monthlyAdjustments: [], sharedAdjustments: []
    };
    const groups = computeCategorySpend(input, categories);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toMatchObject({
      categoryName: "Dining", amount: 1120.25, cardAmount: 800, otherAmount: 320.25, expectedAmount: 1000, difference: 120.25,
      children: [
        { categoryId: "friends", amount: 800, cardAmount: 800, expectedAmount: 500, difference: 300 },
        { categoryId: "family", amount: 200 },
        { categoryName: "No subcategory", amount: 120.25, hasExpected: false }
      ]
    });
    expect(groups[1]).toMatchObject({
      categoryName: "Gifts", amount: 350, hasExpected: false,
      children: [{ categoryId: "friend-gift", expectedAmount: 200, difference: 150 }]
    });
    expect(groups.reduce((sum, row) => sum + row.amount, 0)).toEqual(computeMonthlySummary(input, period).expenseTotal);
  });

  it("preserves negative child amounts and empty child targets even if the parent nets to zero", () => {
    const refund = { ...expense("friends", 200), direction: "inflow", type: "refund" } as TransactionWithRelations;
    const rows = computeCategorySpend({
      transactions: [refund, expense("family", 200)], monthlyAdjustments: [], sharedAdjustments: []
    }, categories);
    expect(rows.find((row) => row.categoryId === "dining")).toMatchObject({
      amount: 0, children: [{ categoryId: "family", amount: 200 }, { categoryId: "friends", amount: -200 }]
    });
    expect(rows.find((row) => row.categoryId === "gifts")).toMatchObject({
      amount: 0, children: [{ categoryId: "friend-gift", expectedAmount: 200, difference: -200 }]
    });
  });

  it("keeps an archived label's historical spending without comparing its retired target", () => {
    const rows = computeCategorySpend({
      transactions: [expense("old", 500)], monthlyAdjustments: [], sharedAdjustments: []
    }, [{ id: "old", name: "Past purchases", expectedMonthlyAmount: 1000, active: false }]);
    expect(rows).toMatchObject([{ categoryId: "old", amount: 500, hasExpected: false }]);
  });

  it("uses the parent budget for highlights, then child budgets if the parent has no target", () => {
    const input = { transactions: [expense("friends", 4000)], monthlyAdjustments: [], sharedAdjustments: [] };
    const summary = computeMonthlySummary(input, period);
    const insights = generateMonthlyInsights(summary, computeCategorySpend(input, categories));
    expect(insights.find((item) => item.id === "over-budget")?.title).toBe("Dining ran high");
    const childOnly = categories.map((row) => row.id === "dining" ? { ...row, expectedMonthlyAmount: null } : row);
    const childInsights = generateMonthlyInsights(summary, computeCategorySpend(input, childOnly));
    expect(childInsights.find((item) => item.id === "over-budget")?.title).toBe("Dining › Friends ran high");
  });
});

import { Prisma, TransactionType } from "@prisma/client";
import { eachMonthOfInterval, endOfMonth, format, startOfMonth } from "date-fns";

import { prisma } from "@/lib/prisma";

import { computeCategorySpend, computeExpectedVsActual, computeMonthlySummary, generateMonthlyInsights } from "./reporting";
import { createMonthPeriod, formatMonthValue } from "./period";

export async function getReferenceData() {
  const [accounts, categories, rules] = await Promise.all([
    prisma.account.findMany({
      where: { active: true },
      orderBy: { name: "asc" }
    }),
    prisma.category.findMany({
      where: { active: true },
      orderBy: [{ parentCategoryId: "asc" }, { name: "asc" }]
    }),
    prisma.categorizationRule.findMany({
      orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
      include: {
        account: true,
        category: true
      }
    })
  ]);

  return { accounts, categories, rules };
}

export async function getPeriodFinanceSnapshot(monthValue?: string | null) {
  const period = createMonthPeriod(monthValue);
  const [transactions, sharedAdjustments, monthlyAdjustments, categories] = await Promise.all([
    prisma.transaction.findMany({
      where: {
        date: {
          gte: period.startDate,
          lte: period.endDate
        }
      },
      include: {
        account: true,
        category: true
      },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }]
    }),
    prisma.sharedAdjustment.findMany({
      where: {
        monthStart: {
          gte: startOfMonth(period.startDate)
        },
        monthEnd: {
          lte: endOfMonth(period.endDate)
        }
      },
      orderBy: { createdAt: "desc" }
    }),
    prisma.monthlyAdjustment.findMany({
      where: {
        monthStart: {
          gte: startOfMonth(period.startDate)
        },
        monthEnd: {
          lte: endOfMonth(period.endDate)
        }
      },
      orderBy: { createdAt: "asc" }
    }),
    prisma.category.findMany({
      where: { active: true },
      orderBy: { name: "asc" }
    })
  ]);

  const summaryInput = { transactions, sharedAdjustments, monthlyAdjustments };
  const summary = computeMonthlySummary(summaryInput, period);
  const categorySpend = computeCategorySpend(summaryInput, categories);
  const expectedVsActual = computeExpectedVsActual(summaryInput, categories);
  const insights = generateMonthlyInsights(summary, categorySpend);

  return {
    period,
    transactions,
    sharedAdjustments,
    monthlyAdjustments,
    categories,
    summary,
    categorySpend,
    expectedVsActual,
    insights
  };
}

export async function getMonthOptions() {
  const [transactionRange, adjustmentRange] = await Promise.all([
    prisma.transaction.aggregate({
      _min: { date: true },
      _max: { date: true }
    }),
    prisma.monthlyAdjustment.aggregate({
      _min: { monthStart: true },
      _max: { monthStart: true }
    })
  ]);

  const minDate = transactionRange._min.date ?? adjustmentRange._min.monthStart ?? new Date("2026-04-01T00:00:00.000Z");
  const maxDate = transactionRange._max.date ?? adjustmentRange._max.monthStart ?? new Date();

  return eachMonthOfInterval({
    start: startOfMonth(minDate),
    end: startOfMonth(maxDate)
  })
    .reverse()
    .map((date) => ({
      value: formatMonthValue(date),
      label: format(date, "MMMM yyyy")
    }));
}

export async function getDashboardTrend() {
  const monthOptions = await getMonthOptions();
  const snapshots = await Promise.all(monthOptions.map((option) => getPeriodFinanceSnapshot(option.value)));

  return snapshots
    .map((snapshot) => ({
      month: snapshot.period.label,
      income: snapshot.summary.incomeTotal,
      expenses: snapshot.summary.expenseTotal,
      investments: snapshot.summary.investmentTotal,
      leftover: snapshot.summary.leftover
    }))
    .reverse();
}

export async function getTopMerchants(monthValue?: string | null) {
  const period = createMonthPeriod(monthValue);
  const rows = await prisma.transaction.groupBy({
    by: ["merchantName"],
    where: {
      date: {
        gte: period.startDate,
        lte: period.endDate
      },
      type: TransactionType.expense,
      excludeFromSpending: false
    },
    _sum: {
      amount: true
    },
    orderBy: {
      _sum: {
        amount: "desc"
      }
    },
    take: 8
  });

  return rows
    .filter((row) => row.merchantName)
    .map((row) => ({
      merchant: row.merchantName ?? "Unknown",
      amount: Number(row._sum.amount ?? 0)
    }));
}

export async function getLargestTransactions(monthValue?: string | null) {
  const period = createMonthPeriod(monthValue);

  return prisma.transaction.findMany({
    where: {
      date: {
        gte: period.startDate,
        lte: period.endDate
      },
      type: {
        in: [TransactionType.expense, TransactionType.investment]
      }
    },
    include: {
      account: true,
      category: true
    },
    orderBy: {
      amount: "desc"
    },
    take: 10
  });
}

export async function getTransactionList(filters: {
  month?: string | null;
  accountId?: string | null;
  categoryId?: string | null;
  type?: string | null;
  uncategorizedOnly?: boolean;
  sharedOnly?: boolean;
  search?: string | null;
}) {
  const period = createMonthPeriod(filters.month);
  const where: Prisma.TransactionWhereInput = {
    date: {
      gte: period.startDate,
      lte: period.endDate
    }
  };

  if (filters.accountId) {
    where.accountId = filters.accountId;
  }

  if (filters.categoryId) {
    where.categoryId = filters.categoryId;
  }

  if (filters.type) {
    where.type = filters.type as TransactionType;
  }

  if (filters.uncategorizedOnly) {
    where.OR = [{ categoryId: null }, { confidence: { in: ["low", "medium"] } }];
  }

  if (filters.sharedOnly) {
    where.isShared = true;
  }

  if (filters.search) {
    const query = filters.search.trim();
    where.AND = [
      ...(where.AND ? (Array.isArray(where.AND) ? where.AND : [where.AND]) : []),
      {
        OR: [
          { rawDescription: { contains: query } },
          { normalizedDescription: { contains: query } },
          { merchantName: { contains: query } }
        ]
      }
    ];
  }

  const transactions = await prisma.transaction.findMany({
    where,
    include: {
      account: true,
      category: true
    },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }]
  });

  return { period, transactions };
}

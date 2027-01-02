import { Prisma, TransactionDirection, TransactionType } from "@prisma/client";

import { prisma } from "@/lib/prisma";

import { categoryOptions, categoryWithParent, typedCategoryOptions } from "./category-paths";
import { computeCategorySpend, computeMonthlySummary, generateMonthlyInsights } from "./reporting";
import { computeContributions } from "./contributions";
import { createMonthPeriod, formatMonthValue } from "./period";
import type { ReportingPeriod, SummaryInput } from "./types";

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
        category: categoryWithParent
      }
    })
  ]);

  const typedCategories = typedCategoryOptions(categories).sort((a, b) => a.name.localeCompare(b.name, "en"));
  return { accounts, categories: categoryOptions(categories), typedCategories, rules };
}

export async function getFinanceSummaryInput(period: ReportingPeriod, db: Prisma.TransactionClient = prisma): Promise<SummaryInput> {
  const [transactions, sharedAdjustments, monthlyAdjustments] = await Promise.all([
    db.transaction.findMany({
      where: {
        date: {
          gte: period.startDate,
          lte: period.endDate
        }
      },
      include: {
        account: true,
        category: categoryWithParent,
        settledExpense: { include: { account: true, category: categoryWithParent } },
        splitSettlements: {
          where: { type: "split_settlement", direction: "inflow" },
          include: { account: true, category: categoryWithParent }
        }
      },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }]
    }),
    db.sharedAdjustment.findMany({
      where: {
        monthStart: {
          gte: period.startDate
        },
        monthEnd: {
          lte: period.endDate
        }
      },
      orderBy: { createdAt: "desc" }
    }),
    db.monthlyAdjustment.findMany({
      where: {
        monthStart: {
          gte: period.startDate
        },
        monthEnd: {
          lte: period.endDate
        }
      },
      orderBy: { createdAt: "asc" }
    })
  ]);
  return { transactions, sharedAdjustments, monthlyAdjustments };
}

export async function getPeriodFinanceSnapshot(monthValue?: string | null, input?: SummaryInput) {
  const period = createMonthPeriod(monthValue);
  const [summaryInput, categories] = await Promise.all([
    input ?? getFinanceSummaryInput(period),
    prisma.category.findMany({
      // Archived categories preserve the exact labels on historical spending.
      orderBy: { name: "asc" }
    })
  ]);

  const contributions = computeContributions(summaryInput);
  const summary = computeMonthlySummary(summaryInput, period, contributions);
  const categorySpend = computeCategorySpend(summaryInput, categories, contributions);
  const expectedVsActual = categorySpend;
  const insights = generateMonthlyInsights(summary, categorySpend);

  return {
    period,
    ...summaryInput,
    categories,
    contributions,
    summary,
    categorySpend,
    expectedVsActual,
    insights
  };
}

export async function getMonthOptions(range?: { selected: string; current: string }) {
  const [transactionRange, adjustmentRange, sharedRange] = await Promise.all([
    prisma.transaction.aggregate({
      _min: { date: true },
      _max: { date: true }
    }),
    prisma.monthlyAdjustment.aggregate({
      _min: { monthStart: true },
      _max: { monthStart: true }
    }),
    prisma.sharedAdjustment.aggregate({
      _min: { monthStart: true },
      _max: { monthStart: true }
    })
  ]);

  const dates = [transactionRange._min.date, transactionRange._max.date, adjustmentRange._min.monthStart,
    adjustmentRange._max.monthStart, sharedRange._min.monthStart, sharedRange._max.monthStart]
    .filter((date): date is Date => date !== null)
    .sort((left, right) => left.getTime() - right.getTime());
  const minDate = dates[0] ?? new Date();
  const maxDate = dates.at(-1) ?? minDate;

  const months = [];
  const cursor = createMonthPeriod(range?.current ?? formatMonthValue(maxDate)).startDate;
  const firstMonth = [formatMonthValue(minDate), range?.selected ?? formatMonthValue(minDate)].sort()[0];
  while (formatMonthValue(cursor) >= firstMonth) {
    const value = formatMonthValue(cursor);
    months.push({ value, label: createMonthPeriod(value).label });
    cursor.setUTCMonth(cursor.getUTCMonth() - 1);
  }
  return months;
}

export async function getLedgerMerchants() {
  const rows = await prisma.transaction.groupBy({
    by: ["merchantName"],
    where: { merchantName: { not: null } },
    orderBy: { merchantName: "asc" }
  });
  return rows.flatMap(({ merchantName }) => merchantName ? [merchantName] : []);
}

export function getTopMerchants(rows: ReturnType<typeof computeContributions>) {
  const totals = new Map<string, number>();
  for (const row of rows) {
    if (row.metric !== "spent") continue;
    const merchant = row.merchant ?? (row.source === "transaction" ? "Unknown merchant" : "Manual adjustments");
    totals.set(merchant, (totals.get(merchant) ?? 0) + row.paise);
  }
  return [...totals].filter(([, amount]) => amount !== 0)
    .sort(([, a], [, b]) => Math.abs(b) - Math.abs(a))
    .map(([merchant, amount]) => ({ merchant, amount: amount / 100 }));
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
      category: categoryWithParent
    },
    orderBy: {
      amount: "desc"
    },
    take: 10
  });
}

function parseLedgerDate(value?: string) {
  if (!value || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(value + "T00:00:00.000Z");
  if (!Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value) return date;
}

function parseLedgerAmount(value?: string) {
  if (!value || !/^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) return undefined;
  const amount = new Prisma.Decimal(value);
  if (amount.gte(0) && amount.lte(999999999999999) && amount.decimalPlaces() <= 2) return amount;
}

export function ledgerDescriptionFilter(query: string): Prisma.TransactionWhereInput {
  return {
    OR: [
      { displayName: { contains: query } },
      { rawDescription: { contains: query } },
      { normalizedDescription: { contains: query } },
      { merchantName: { contains: query } }
    ]
  };
}

export async function getTransactionList(filters: {
  month?: string | null;
  allDates?: boolean;
  start?: string;
  end?: string;
  minAmount?: string;
  maxAmount?: string;
  direction?: string;
  sourceFileId?: string;
  accountId?: string | null;
  categoryId?: string | null;
  merchant?: string;
  type?: string | null;
  page?: number;
  edit?: string;
  uncertainOnly?: boolean;
  sharedOnly?: boolean;
  search?: string | null;
}) {
  const period = createMonthPeriod(filters.month);
  const start = parseLedgerDate(filters.start);
  const end = parseLedgerDate(filters.end);
  end?.setUTCHours(23, 59, 59, 999);
  const minAmount = parseLedgerAmount(filters.minAmount);
  const maxAmount = parseLedgerAmount(filters.maxAmount);
  const where: Prisma.TransactionWhereInput = { sourceFileId: filters.sourceFileId };

  if (start || end) {
    where.date = { gte: start, lte: end };
  } else if (!filters.allDates && !filters.sourceFileId) {
    where.date = { gte: period.startDate, lte: period.endDate };
  }

  if (minAmount || maxAmount) where.amount = { gte: minAmount, lte: maxAmount };
  if (filters.direction === TransactionDirection.inflow || filters.direction === TransactionDirection.outflow) {
    where.direction = filters.direction;
  }

  if (filters.accountId) {
    where.accountId = filters.accountId;
  }

  if (filters.categoryId) {
    if (filters.categoryId === "uncategorized") where.categoryId = null;
    else where.OR = [{ categoryId: filters.categoryId }, { category: { parentCategoryId: filters.categoryId } }];
  }

  if (filters.merchant) where.merchantName = filters.merchant;

  if (filters.type && Object.values<string>(TransactionType).includes(filters.type)) {
    where.type = filters.type as TransactionType;
  }

  if (filters.uncertainOnly) where.confidence = { in: ["low", "medium"] };

  if (filters.sharedOnly) {
    where.isShared = true;
  }

  const query = filters.search?.trim();
  if (query) where.AND = ledgerDescriptionFilter(query);

  const pageSize = 50;
  const totals = await prisma.transaction.findMany({
    where,
    select: {
      amount: true, direction: true, date: true, type: true, accountId: true, categoryId: true,
      account: { select: { name: true } }, category: { select: { name: true, parentCategory: { select: { name: true } } } }
    }
  });
  const pages = Math.max(1, Math.ceil(totals.length / pageSize));
  const page = Math.min(pages, Math.max(1, Math.floor(filters.page || 1)));
  const include = { account: true, category: categoryWithParent };
  const [transactions, editTransaction] = await Promise.all([
    prisma.transaction.findMany({
      where, include, skip: (page - 1) * pageSize, take: pageSize,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }, { id: "asc" }]
    }),
    filters.edit ? prisma.transaction.findFirst({ where: { ...where, id: filters.edit }, include }) : null
  ]);

  return { period, transactions, totals, page, pages, editTransaction };
}

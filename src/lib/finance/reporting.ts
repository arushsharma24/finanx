import { computeContributions, sumContributions, toPaise, type Contribution } from "./contributions";

import type {
  CategorySpendRow,
  MonthlyInsight,
  MonthlySummary,
  ReportingPeriod,
  SummaryInput
} from "./types";

function adjustmentPaise(row: SummaryInput["monthlyAdjustments"][number]) {
  return toPaise(row.amount) * (row.transactionType === "refund" ? -1 : 1);
}

export function computeMonthlySummary(input: SummaryInput, _period: ReportingPeriod, rows = computeContributions(input)): MonthlySummary {
  const { earned, spent, invested, reimbursed } = sumContributions(rows);
  const sourceAdjustments = input.monthlyAdjustments.filter((row) => row.view === "source");
  const cardAdjustments = sourceAdjustments
    .filter((row) => !/upi|cash/i.test(row.label))
    .reduce((sum, row) => sum + adjustmentPaise(row), 0);
  const totalSourceAdjustments = sourceAdjustments.reduce((sum, row) => sum + adjustmentPaise(row), 0);
  const sum = (predicate: (row: Contribution) => boolean) =>
    rows.reduce((total, row) => total + (predicate(row) ? row.paise : 0), 0);
  const historicalSpend = sum((row) => row.metric === "spent" && row.source === "summary");
  const sourceReconciliation = historicalSpend - totalSourceAdjustments;
  const cardSpend = sum((row) => row.metric === "spent" && row.card) + cardAdjustments;
  const unallocated = earned + reimbursed - spent - invested;

  return {
    earnedTotal: earned / 100,
    incomeTotal: (earned + reimbursed) / 100,
    expenseTotal: spent / 100,
    investmentTotal: invested / 100,
    investmentWithdrawals: -sum((row) => row.metric === "invested" && row.paise < 0) / 100,
    transferTotal: rows.reduce((total, row) => total + (row.type === "transfer" ? row.originalPaise : 0), 0) / 100,
    reimbursementTotal: reimbursed / 100,
    refundTotal: -sum((row) => row.metric === "spent" && row.type === "refund") / 100,
    sharedAdjustmentTotal: sum((row) => row.source === "shared") / 100,
    leftover: unallocated / 100,
    savingsRate: earned + reimbursed > 0 ? unallocated / (earned + reimbursed) * 100 : 0,
    creditCardSpend: cardSpend / 100,
    upiBankSpend: (spent - cardSpend - sourceReconciliation) / 100,
    sourceReconciliation: sourceReconciliation / 100,
    splitSettlementTotal: -sum((row) => row.metric === "spent" && row.type === "split_settlement") / 100
  };
}

export function computeCategorySpend(
  input: SummaryInput,
  categories: Array<{ id: string; name: string; expectedMonthlyAmount: unknown }>,
  rows = computeContributions(input)
) {
  const categoryMap = new Map(categories.map((category) => [category.id, {
    categoryId: category.id, categoryName: category.name, paise: 0, cardPaise: 0,
    hasExpected: category.expectedMonthlyAmount != null,
    expectedPaise: category.expectedMonthlyAmount == null ? 0 : toPaise(String(category.expectedMonthlyAmount))
  }]));
  const uncategorized = { categoryId: "uncategorized", categoryName: "Uncategorized", paise: 0, cardPaise: 0, expectedPaise: 0, hasExpected: false };
  categoryMap.set(uncategorized.categoryId, uncategorized);

  for (const row of rows) {
    if (row.metric !== "spent" || row.source === "summary") continue;
    const category = categoryMap.get(row.categoryId ?? "") ?? uncategorized;
    category.paise += row.paise;
    if (row.card) category.cardPaise += row.paise;
  }
  const adjustments = input.monthlyAdjustments.filter((row) => row.view === "category");
  for (const row of adjustments) {
    (categoryMap.get(row.categoryId ?? "") ?? uncategorized).paise += adjustmentPaise(row);
  }
  if (adjustments.length || rows.some((row) => row.source === "summary" && row.metric === "spent")) {
    const paise = rows.reduce((total, row) => total + (row.source === "summary" && row.metric === "spent" ? row.paise : 0), 0)
      - adjustments.reduce((total, row) => total + adjustmentPaise(row), 0);
    categoryMap.set("summary-reconciliation", {
      categoryId: "summary-reconciliation", categoryName: "Summary reconciliation", paise, cardPaise: 0, expectedPaise: 0, hasExpected: false
    });
  }

  return [...categoryMap.values()]
    .filter((row) => row.paise !== 0 || row.hasExpected)
    .map(({ paise, expectedPaise, cardPaise, ...row }) => ({
      ...row, amount: paise / 100, cardAmount: cardPaise / 100, otherAmount: (paise - cardPaise) / 100,
      expectedAmount: expectedPaise / 100, difference: (paise - expectedPaise) / 100
    }))
    .sort((a, b) => b.amount - a.amount);
}

export function computeExpectedVsActual(
  input: SummaryInput,
  categories: Array<{ id: string; name: string; expectedMonthlyAmount: unknown }>
) {
  return computeCategorySpend(input, categories);
}

export function generateMonthlyInsights(summary: MonthlySummary, categorySpend: CategorySpendRow[]): MonthlyInsight[] {
  const insights: MonthlyInsight[] = [];
  const topCategories = [...categorySpend].slice(0, 3);

  if (topCategories.length > 0) {
    insights.push({
      id: "top-categories",
      title: "Top spending categories",
      detail: `Top categories this period: ${topCategories.map((category) => category.categoryName).join(", ")}.`
    });
  }

  const overBudgetCategory = categorySpend
    .filter((row) => row.hasExpected && row.difference > Math.max(2000, row.expectedAmount * 0.25))
    .sort((a, b) => b.difference - a.difference)[0];

  if (overBudgetCategory) {
    insights.push({
      id: "over-budget",
      title: `${overBudgetCategory.categoryName} ran high`,
      detail: `${overBudgetCategory.categoryName} is ${overBudgetCategory.difference.toFixed(2)} above expected.`
    });
  }

  if (summary.investmentTotal > 0 && summary.incomeTotal > 0) {
    insights.push({
      id: "investment-rate",
      title: "Investments stayed visible",
      detail: `You invested ${((summary.investmentTotal / summary.incomeTotal) * 100).toFixed(1)}% of income.`
    });
  }

  insights.push({
    id: "leftover",
    title: "Unallocated for the month",
    detail: `Earned plus reimbursements, less spending and net investments, comes to ${summary.leftover.toFixed(2)}.`
  });

  return insights;
}

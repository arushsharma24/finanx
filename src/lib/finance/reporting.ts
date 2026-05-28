import {
  AccountType,
  MonthlyAdjustmentView,
  SharedAdjustmentType,
  TransactionDirection,
  TransactionType
} from "@prisma/client";

import type {
  CategorySpendRow,
  MonthlyInsight,
  MonthlySummary,
  ReportingPeriod,
  SummaryInput,
  TransactionWithRelations
} from "./types";

function decimalToNumber(value: unknown) {
  if (typeof value === "number") {
    return value;
  }

  if (typeof value === "string") {
    return Number(value);
  }

  if (value && typeof value === "object" && "toNumber" in value && typeof value.toNumber === "function") {
    return value.toNumber();
  }

  return 0;
}

function personalExpenseFromTransaction(transaction: TransactionWithRelations) {
  if (transaction.excludeFromSpending) {
    return 0;
  }

  if (transaction.type !== TransactionType.expense) {
    return 0;
  }

  return transaction.isShared && transaction.personalShareAmount != null
    ? decimalToNumber(transaction.personalShareAmount)
    : decimalToNumber(transaction.amount);
}

function sumAdjustmentsForType(input: SummaryInput["monthlyAdjustments"], transactionType: TransactionType) {
  return input
    .filter((adjustment) => adjustment.view === MonthlyAdjustmentView.summary && adjustment.transactionType === transactionType)
    .reduce((sum, adjustment) => sum + decimalToNumber(adjustment.amount), 0);
}

function sumSourceAdjustments(
  input: SummaryInput["monthlyAdjustments"],
  predicate: (label: string) => boolean
) {
  return input
    .filter((adjustment) => adjustment.view === MonthlyAdjustmentView.source && predicate(adjustment.label.toLowerCase()))
    .reduce((sum, adjustment) => sum + decimalToNumber(adjustment.amount), 0);
}

export function computeMonthlySummary(input: SummaryInput, _period: ReportingPeriod): MonthlySummary {
  const incomeFromTransactions = input.transactions
    .filter((transaction) => transaction.type === TransactionType.income && transaction.direction === TransactionDirection.inflow)
    .reduce((sum, transaction) => sum + decimalToNumber(transaction.amount), 0);

  const reimbursementFromTransactions = input.transactions
    .filter((transaction) => transaction.type === TransactionType.reimbursement)
    .reduce((sum, transaction) => sum + decimalToNumber(transaction.amount), 0);

  const investmentFromTransactions = input.transactions
    .filter((transaction) => transaction.type === TransactionType.investment)
    .reduce((sum, transaction) => sum + decimalToNumber(transaction.amount), 0);

  const transferFromTransactions = input.transactions
    .filter((transaction) => transaction.type === TransactionType.transfer)
    .reduce((sum, transaction) => sum + decimalToNumber(transaction.amount), 0);

  const refundFromTransactions = input.transactions
    .filter((transaction) => transaction.type === TransactionType.refund)
    .reduce((sum, transaction) => sum + decimalToNumber(transaction.amount), 0);

  const expenseFromTransactions = input.transactions.reduce(
    (sum, transaction) => sum + personalExpenseFromTransaction(transaction),
    0
  );

  const sharedAdjustmentTotal = input.sharedAdjustments.reduce((sum, adjustment) => {
    const amount = decimalToNumber(adjustment.amount);
    return sum + (adjustment.adjustmentType === SharedAdjustmentType.increase_expense ? amount : -amount);
  }, 0);

  const summaryIncome = incomeFromTransactions + sumAdjustmentsForType(input.monthlyAdjustments, TransactionType.income);
  const summaryReimbursement =
    reimbursementFromTransactions + sumAdjustmentsForType(input.monthlyAdjustments, TransactionType.reimbursement);
  const summaryInvestment =
    investmentFromTransactions + sumAdjustmentsForType(input.monthlyAdjustments, TransactionType.investment);
  const summaryTransfer =
    transferFromTransactions + sumAdjustmentsForType(input.monthlyAdjustments, TransactionType.transfer);
  const summaryRefund = refundFromTransactions + sumAdjustmentsForType(input.monthlyAdjustments, TransactionType.refund);
  const summaryExpense =
    expenseFromTransactions +
    sumAdjustmentsForType(input.monthlyAdjustments, TransactionType.expense) +
    sumAdjustmentsForType(input.monthlyAdjustments, TransactionType.adjustment) +
    sharedAdjustmentTotal -
    summaryRefund;

  const grossIncome = summaryIncome + summaryReimbursement;
  const leftover = grossIncome - summaryExpense - summaryInvestment;
  const savingsRate = grossIncome > 0 ? (leftover / grossIncome) * 100 : 0;

  const creditCardSpendFromTransactions = input.transactions
    .filter((transaction) => transaction.account.type === AccountType.credit_card && transaction.type === TransactionType.expense)
    .reduce((sum, transaction) => sum + personalExpenseFromTransaction(transaction), 0);

  const bankSpendFromTransactions = input.transactions
    .filter((transaction) =>
      (transaction.account.type === AccountType.bank_account ||
        transaction.account.type === AccountType.cash ||
        transaction.account.type === AccountType.wallet) &&
      transaction.type === TransactionType.expense
    )
    .reduce((sum, transaction) => sum + personalExpenseFromTransaction(transaction), 0);

  return {
    incomeTotal: grossIncome,
    expenseTotal: summaryExpense,
    investmentTotal: summaryInvestment,
    transferTotal: summaryTransfer,
    reimbursementTotal: summaryReimbursement,
    refundTotal: summaryRefund,
    sharedAdjustmentTotal,
    leftover,
    savingsRate,
    creditCardSpend:
      creditCardSpendFromTransactions +
      sumSourceAdjustments(input.monthlyAdjustments, (label) => !label.includes("upi") && !label.includes("cash")),
    upiBankSpend:
      bankSpendFromTransactions + sumSourceAdjustments(input.monthlyAdjustments, (label) => label.includes("upi") || label.includes("cash"))
  };
}

export function computeCategorySpend(
  input: SummaryInput,
  categories: Array<{ id: string; name: string; expectedMonthlyAmount: unknown }>
) {
  const categoryMap = new Map<string, CategorySpendRow>();

  for (const category of categories) {
    categoryMap.set(category.id, {
      categoryId: category.id,
      categoryName: category.name,
      amount: 0,
      expectedAmount: decimalToNumber(category.expectedMonthlyAmount),
      difference: 0
    });
  }

  for (const adjustment of input.monthlyAdjustments) {
    if (adjustment.view !== MonthlyAdjustmentView.category || !adjustment.categoryId) {
      continue;
    }

    const row = categoryMap.get(adjustment.categoryId);
    if (!row) {
      continue;
    }

    const signedAmount =
      adjustment.transactionType === TransactionType.refund
        ? -decimalToNumber(adjustment.amount)
        : decimalToNumber(adjustment.amount);

    row.amount += signedAmount;
  }

  for (const transaction of input.transactions) {
    if (
      !transaction.categoryId ||
      transaction.excludeFromSpending ||
      !(transaction.type === TransactionType.expense || transaction.type === TransactionType.refund)
    ) {
      continue;
    }

    const row = categoryMap.get(transaction.categoryId);
    if (!row) {
      continue;
    }

    row.amount +=
      transaction.type === TransactionType.refund
        ? -decimalToNumber(transaction.amount)
        : personalExpenseFromTransaction(transaction);
  }

  for (const adjustment of input.sharedAdjustments) {
    if (!adjustment.categoryId) {
      continue;
    }

    const row = categoryMap.get(adjustment.categoryId);
    if (!row) {
      continue;
    }

    const amount = decimalToNumber(adjustment.amount);
    row.amount += adjustment.adjustmentType === SharedAdjustmentType.increase_expense ? amount : -amount;
  }

  return [...categoryMap.values()]
    .map((row) => ({
      ...row,
      difference: row.amount - row.expectedAmount
    }))
    .filter((row) => row.amount !== 0 || row.expectedAmount !== 0)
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
    .filter((row) => row.expectedAmount > 0 && row.difference > Math.max(2000, row.expectedAmount * 0.25))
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
    title: "Leftover after spending and investing",
    detail: `This period closes with ${summary.leftover.toFixed(2)} left over.`
  });

  return insights;
}

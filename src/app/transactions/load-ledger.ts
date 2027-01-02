import { resolveImportMonth } from "@/lib/finance/import-coverage";
import { getLedgerMerchants } from "@/lib/finance/queries";
import { prisma } from "@/lib/prisma";
import { createMonthPeriod, getMonthOptions, getReferenceData, getTransactionList } from "@/lib/finance";

export async function loadLedger(params: Record<string, string | undefined>) {
  const categoryId = params.uncategorized === "1" ? "uncategorized" : params.categoryId;
  const statementId = params.statement || undefined;
  const [monthOptions, statement] = await Promise.all([
    getMonthOptions(),
    statementId ? prisma.statementImport.findUnique({ where: { id: statementId }, select: { id: true, filename: true, batchId: true } }) : null
  ]);
  const month = typeof params.month === "string" && /^[1-9]\d{3}-(?:0[1-9]|1[0-2])$/.test(params.month)
    ? params.month : monthOptions[0].value;
  const ledgerMonth = params.month === "all" ? "all" : month;
  if (!monthOptions.some((option) => option.value === month)) monthOptions.unshift({ value: month, label: createMonthPeriod(month).label });
  const [{ accounts, categories, typedCategories }, { transactions, totals, page, pages, editTransaction }, merchants] = await Promise.all([
    getReferenceData(),
    getTransactionList({
      month,
      allDates: ledgerMonth === "all",
      start: params.start,
      end: params.end,
      minAmount: params.minAmount,
      maxAmount: params.maxAmount,
      direction: params.direction,
      sourceFileId: statementId,
      accountId: params.accountId,
      categoryId,
      merchant: params.merchant,
      type: params.type,
      uncertainOnly: params.uncertain === "1",
      page: Number(params.page),
      edit: params.edit,
      sharedOnly: params.shared === "1",
      search: params.search
    }),
    getLedgerMerchants()
  ]);
  const filters = Object.fromEntries(
    Object.entries(params).filter((entry): entry is [string, string] => entry[0] !== "edit" && entry[0] !== "from" && typeof entry[1] === "string")
  );
  const ledgerQuery = new URLSearchParams({ ...filters, month: ledgerMonth }).toString();
  const fromQueue = params.from === "queue";
  const reviewMonth = resolveImportMonth(month).selected;
  const archivedFilter = categoryId && categoryId !== "uncategorized" && !categories.some(({ id }) => id === categoryId)
    ? await prisma.category.findFirst({ where: { id: categoryId, active: false }, select: { name: true } }) : null;
  // Load credits by their own filters so Prisma does not bind every expense ID
  // in the query that excludes the settlement currently being edited.
  const [expenseRows, credits] = editTransaction ? await Promise.all([
    prisma.transaction.findMany({
      where: { type: "expense", id: { not: editTransaction.id } },
      select: {
        id: true, date: true, displayName: true, rawDescription: true, amount: true,
        account: { select: { name: true } }, category: { select: { name: true, parentCategory: { select: { name: true } } } },
        excludeFromSpending: true, personalShareAmount: true
      },
      orderBy: [{ date: "desc" }, { id: "asc" }]
    }),
    prisma.transaction.findMany({
      where: {
        id: { not: editTransaction.id }, type: "split_settlement", direction: "inflow", excludeFromSpending: false,
        settledExpenseId: { not: null }
      },
      select: { settledExpenseId: true, amount: true }
    })
  ]) : [[], []];
  const byExpense = new Map<string, typeof credits>();
  for (const credit of credits) {
    if (!credit.settledExpenseId) continue;
    const linked = byExpense.get(credit.settledExpenseId);
    if (linked) linked.push(credit);
    else byExpense.set(credit.settledExpenseId, [credit]);
  }
  const expenses = expenseRows.map((expense) => ({ ...expense, splitSettlements: byExpense.get(expense.id) ?? [] }));

  return {
    accounts, categories, typedCategories, merchants, monthOptions, statementId, statement, month, ledgerMonth,
    reviewMonth, filters, ledgerQuery, categoryId, transactions, totals, page, pages, editTransaction, fromQueue, expenses, archivedFilter
  };
}

import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import { confirmedCategoryHistory } from "./category-context";
import { categoryOptions } from "./category-paths";
import type { ImportMetadata } from "./import";
import { possibleRefund, refundWindowMs, statementRefundHints } from "./refund-candidates";
import { scopedPayee } from "./scoped-type-rules";

export type ImportWriteRow = Omit<Prisma.TransactionCreateManyInput, "amount" | "date"> & { amount: number; date: Date };

export type ImportDecisions = {
  updatedAt: string;
  categories: Record<number, string>;
  refunds: Record<number, string>;
};

const expenseEvidence = {
  id: true, date: true, amount: true, direction: true, type: true, rawDescription: true,
  normalizedDescription: true, categoryId: true, excludeFromSpending: true
} as const;

export async function statementReview(accountId: string, metadata: ImportMetadata) {
  const rows = (metadata.previewRows ?? []).flatMap((row, index) =>
    (metadata.reconciliation?.rows[index]?.status ?? (row.duplicate ? "matched" : "new")) === "new"
      ? [{ ...row, index, key: `row:${index}` }] : []);
  const expenses = rows.filter(row => row.direction === "outflow" && row.type === "expense" && !row.categoryId);
  let earliestCredit = Infinity;
  let latestCredit = -Infinity;
  for (const row of rows) {
    if (row.direction !== "inflow") continue;
    const date = new Date(row.date).getTime();
    earliestCredit = Math.min(earliestCredit, date);
    latestCredit = Math.max(latestCredit, date);
  }
  const [options, ledger] = await Promise.all([
    expenses.length ? prisma.category.findMany({
      where: { active: true }, select: { id: true, name: true, parentCategoryId: true }
    }).then(categoryOptions) : [],
    Number.isFinite(earliestCredit) ? prisma.transaction.findMany({
      where: {
        accountId, type: "expense", direction: "outflow", excludeFromSpending: false, refunds: { none: { type: "refund" } },
        date: { gte: new Date(earliestCredit - refundWindowMs), lte: new Date(latestCredit) }
      },
      select: expenseEvidence, orderBy: [{ date: "desc" }, { id: "asc" }]
    }) : []
  ]);
  const history = expenses.length ? await confirmedCategoryHistory(accountId, new Map(options.map(({ id, name }) => [id, name]))) : null;
  const categories = expenses.flatMap(row => {
    const payee = scopedPayee(row.normalizedDescription);
    const categories = payee ? history?.get(payee) : undefined;
    if (categories?.length !== 1) return [];
    const suggestion = options.find(option => option.name === categories[0].category);
    return suggestion ? [{ index: row.index, date: row.date.slice(0, 10), description: row.rawDescription,
      suggestion, count: categories[0].count }] : [];
  });
  const refunds = statementRefundHints(rows, ledger.map(row => ({ ...row, key: `ledger:${row.id}` })));
  return { options, categories, refunds };
}

export async function reviewImportRows(
  db: Prisma.TransactionClient, accountId: string, rows: Map<number, ImportWriteRow>, decisions: ImportDecisions
) {
  const categoryIds = [...new Set(Object.values(decisions.categories))];
  const active = categoryIds.length ? await db.category.findMany({
    where: { id: { in: categoryIds }, active: true, OR: [{ parentCategoryId: null }, { parentCategory: { is: { active: true } } }] },
    select: { id: true }
  }) : [];
  if (active.length !== categoryIds.length) return false;

  for (const [index, categoryId] of Object.entries(decisions.categories)) {
    const row = rows.get(Number(index));
    if (!row || row.type !== "expense" || row.direction !== "outflow") return false;
    Object.assign(row, { categoryId, subcategory: null, confidence: "manual" });
  }

  const used = new Set<string>();
  for (const [index, key] of Object.entries(decisions.refunds)) {
    const credit = rows.get(Number(index));
    if (!credit || used.has(key)) return false;
    const pending = /^row:\d+$/.test(key) ? rows.get(Number(key.slice(4))) : undefined;
    const ledger = key.startsWith("ledger:") ? await db.transaction.findFirst({
      where: { id: key.slice(7), accountId, refunds: { none: { type: "refund" } } }, select: expenseEvidence
    }) : null;
    const purchase = pending ?? ledger;
    if (!purchase || purchase.type !== "expense" || !possibleRefund(purchase, credit)) return false;
    if (pending) pending.id ??= randomUUID();
    Object.assign(credit, {
      type: "refund", typeDecision: "manual", confidence: "manual",
      refundExpenseId: purchase.id, categoryId: purchase.categoryId ?? null, subcategory: null
    });
    used.add(key);
  }
  return true;
}

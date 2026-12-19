import type { Prisma } from "@prisma/client";

export const categorizationQueueWhere = {
  type: { in: ["expense", "refund", "split_settlement"] },
  settledExpenseId: null,
  excludeFromSpending: false,
  confidence: { not: "manual" },
  OR: [{ categoryId: null }, { confidence: { in: ["low", "medium"] } }]
} satisfies Prisma.TransactionWhereInput;

export const suggestionBatchSize = 5;

// Archived rules can leave high-confidence labels on old purchases.
// Keep explicit manual decisions out of both lists.
export const suggestibleExpense = {
  type: "expense", direction: "outflow", settledExpenseId: null, excludeFromSpending: false,
  confidence: { not: "manual" },
  OR: [...categorizationQueueWhere.OR, { category: { active: false } }]
} satisfies Prisma.TransactionWhereInput;

// The cursor can cease to match after approval. Exclude its ID explicitly
// because a positional skip would discard the next eligible expense.
export function suggestionPage(archived: boolean, after: string) {
  const where = archived ? { ...suggestibleExpense, category: { active: false } } : suggestibleExpense;
  return {
    where: after ? { ...where, id: { not: after } } : where,
    ...(after && { cursor: { id: after } }),
    take: suggestionBatchSize,
    orderBy: [{ date: "desc" }, { id: "desc" }]
  } satisfies Prisma.TransactionFindManyArgs;
}

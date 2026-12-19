import type { Prisma } from "@prisma/client";

export const categorizationQueueWhere: Prisma.TransactionWhereInput = {
  type: { in: ["expense", "refund", "split_settlement"] },
  settledExpenseId: null,
  excludeFromSpending: false,
  confidence: { not: "manual" },
  OR: [{ categoryId: null }, { confidence: { in: ["low", "medium"] } }]
};

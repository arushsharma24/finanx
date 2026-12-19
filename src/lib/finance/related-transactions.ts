import type { Prisma, Transaction } from "@prisma/client";

import { prisma } from "@/lib/prisma";

const day = 24 * 60 * 60 * 1000;

function referenceTokens(description: string) {
  return description.match(/\b\d{8,}\b/g) ?? [];
}

export async function getRelatedTransactions(transaction: Transaction) {
  const time = transaction.date.getTime();
  const within = (days: number) => ({ gte: new Date(time - days * day), lte: new Date(time + days * day) });
  const references = new Set(referenceTokens(transaction.rawDescription));
  const description = transaction.normalizedDescription;
  const matches: Prisma.TransactionWhereInput[] = [
    { date: within(1), amount: transaction.amount }
  ];
  if (references.size) {
    matches.push({
      date: within(7),
      OR: [...references].map((reference) => ({ rawDescription: { contains: reference } }))
    });
  }
  if (description.length >= 4) {
    matches.push({
      date: within(90),
      normalizedDescription: description,
      categoryId: { not: null }
    });
  }

  const candidates = await prisma.transaction.findMany({
    where: { id: { not: transaction.id }, OR: matches },
    select: {
      id: true, date: true, direction: true, amount: true, displayName: true, rawDescription: true, normalizedDescription: true,
      account: { select: { name: true } }, category: { select: { name: true, parentCategory: { select: { name: true } } } }
    }
  });

  return candidates.flatMap((candidate) => {
    const distance = Math.abs(candidate.date.getTime() - time);
    const sharedReference = distance <= 7 * day && referenceTokens(candidate.rawDescription).some((token) => references.has(token));
    const sameAmount = distance <= day && candidate.amount.equals(transaction.amount);
    const sameDescription = candidate.category && description.length >= 4 && candidate.normalizedDescription === description;
    const reason = sharedReference ? "Matching reference in description"
      : sameAmount ? "Same amount within 24 hours"
      : sameDescription ? "Same description on a categorized transaction" : null;
    if (!reason) return [];

    return [{
      ...candidate,
      amount: Number(candidate.amount),
      distance,
      reason,
      rank: sharedReference ? 0 : sameAmount ? 1 : 2
    }];
  }).sort((left, right) => left.rank - right.rank || left.distance - right.distance || left.id.localeCompare(right.id)).slice(0, 5);
}

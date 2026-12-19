import type { Transaction } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import { scopedPayee } from "./scoped-type-rules";
import { possibleRefund, refundWindowMs } from "./refund-candidates";

export async function categoryContext(
  row: Pick<Transaction, "id" | "accountId" | "date" | "amount" | "direction" | "rawDescription" | "normalizedDescription">,
  paths: Map<string, string>
) {
  const payee = scopedPayee(row.normalizedDescription);
  const [history, credits] = await Promise.all([
    payee ? confirmedCategoryHistory(row.accountId, paths) : null,
    prisma.transaction.findMany({
      where: {
        accountId: row.accountId, direction: "inflow", amount: row.amount,
        date: { gte: row.date, lte: new Date(row.date.getTime() + refundWindowMs) }
      },
      select: { date: true, amount: true, direction: true, rawDescription: true, normalizedDescription: true, type: true },
      orderBy: [{ date: "asc" }, { id: "asc" }]
    })
  ]);

  const confirmedCategories = payee ? (history?.get(payee) ?? []).slice(0, 4) : [];
  const matches = credits.flatMap(credit => {
    const evidence = possibleRefund(row, credit);
    return evidence ? [{ date: credit.date.toISOString().slice(0, 10), description: credit.rawDescription.slice(0, 140), evidence }] : [];
  });
  const strongest = matches.filter(match => match.evidence !== "matching amount only");
  return { confirmedCategories, possibleRefunds: (strongest.length ? strongest : matches).slice(0, 2) };
}

export async function confirmedCategoryHistory(accountId: string, paths: Map<string, string>) {
  const rows = await prisma.transaction.findMany({
    where: { accountId, direction: "outflow", type: "expense", confidence: "manual", categoryId: { in: [...paths.keys()] } },
    select: { categoryId: true, normalizedDescription: true }
  });
  const byPayee = new Map<string, Map<string, number>>();
  for (const row of rows) {
    const payee = scopedPayee(row.normalizedDescription);
    const path = paths.get(row.categoryId ?? "");
    if (!payee || !path) continue;
    const counts = byPayee.get(payee) ?? new Map<string, number>();
    counts.set(path, (counts.get(path) ?? 0) + 1);
    byPayee.set(payee, counts);
  }
  return new Map([...byPayee].map(([payee, counts]) => [
    payee,
    [...counts].sort(([a, countA], [b, countB]) => countB - countA || a.localeCompare(b))
      .map(([category, count]) => ({ category, count }))
  ]));
}

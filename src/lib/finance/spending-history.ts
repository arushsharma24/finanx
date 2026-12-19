import { prisma } from "@/lib/prisma";

import { getDashboardData, type DashboardMonth } from "./dashboard";
import type { CategoryRef } from "./types";
import { spendingPatterns } from "./spending-patterns";

export async function getSpendingPatterns(current: DashboardMonth, categories: CategoryRef[]) {
  // A reviewed spending month necessarily has at least one source review.
  const reviews = await prisma.monthImportReview.findMany({
    where: { month: { lt: current.month } },
    distinct: ["month"], select: { month: true }, orderBy: { month: "asc" }
  });
  const history = reviews.length ? (await getDashboardData(reviews.map(({ month }) => month))).rows : [];
  return spendingPatterns(current, history, categories);
}

import { prisma } from "@/lib/prisma";

import { suggestibleExpense } from "./categorization-queue";
import { categoryLabel, categoryTypeWhere, categoryWithParent } from "./category-paths";

export type CategorySelection = { id: string; updatedAt: string; categoryId: string; path: string };

export class StaleCategoryReview extends Error {}

export async function saveReviewedCategories(selections: CategorySelection[]) {
  await prisma.$transaction(async db => {
    const categories = await db.category.findMany({
      where: { id: { in: selections.map(item => item.categoryId) }, active: true, ...categoryTypeWhere("expense") },
      ...categoryWithParent
    });
    const paths = new Map(categories.map(category => [category.id, categoryLabel(category)]));
    for (const { id, updatedAt, categoryId, path } of selections) {
      if (paths.get(categoryId) !== path) throw new StaleCategoryReview();
      const saved = await db.transaction.updateMany({
        where: { ...suggestibleExpense, id, updatedAt: new Date(updatedAt) },
        data: { categoryId, subcategory: null, confidence: "manual" }
      });
      if (!saved.count) throw new StaleCategoryReview();
    }
  });
}

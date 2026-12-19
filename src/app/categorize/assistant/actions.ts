"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { suggestibleExpense, suggestionBatchSize } from "@/lib/finance/categorization-queue";
import { categoryLabel, categoryWithParent } from "@/lib/finance/category-paths";
import { prisma } from "@/lib/prisma";

const input = z.object({
  after: z.string().min(1),
  archived: z.boolean(),
  selections: z.array(z.object({
    id: z.string().min(1), updatedAt: z.string().datetime(), categoryId: z.string().min(1), path: z.string().min(1)
  }).strict()).min(1).max(suggestionBatchSize)
}).strict();

class StaleReview extends Error {}

export async function applyCategories(inputData: z.input<typeof input>) {
  const parsed = input.safeParse(inputData);
  if (!parsed.success) return "Check your selections and try again.";
  const { selections, after, archived } = parsed.data;
  try {
    await prisma.$transaction(async (db) => {
      const categories = await db.category.findMany({
        where: { id: { in: selections.map(item => item.categoryId) }, active: true },
        ...categoryWithParent
      });
      for (const { id, updatedAt, categoryId, path } of selections) {
        if (categoryLabel(categories.find(category => category.id === categoryId)) !== path) throw new StaleReview();
        const saved = await db.transaction.updateMany({
          where: { ...suggestibleExpense, id, updatedAt: new Date(updatedAt) },
          data: { categoryId, subcategory: null, confidence: "manual" }
        });
        if (!saved.count) throw new StaleReview();
      }
    });
  } catch (cause) {
    if (cause instanceof StaleReview) return "An expense or category changed. Nothing was applied. Refresh and review again.";
    throw cause;
  }

  for (const path of ["/dashboard", "/review", "/transactions", "/categorize", "/categorize/assistant", "/categories", "/reports/monthly"]) {
    revalidatePath(path);
  }
  const params = new URLSearchParams({ after, saved: String(selections.length) });
  if (archived) params.set("archived", "1");
  redirect(`/categorize/assistant?${params}`);
}

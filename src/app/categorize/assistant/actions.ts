"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { suggestionBatchSize } from "@/lib/finance/categorization-queue";
import { saveReviewedCategories, StaleCategoryReview } from "@/lib/finance/review-categories";

const input = z.object({
  after: z.string().min(1),
  archived: z.boolean(),
  selections: z.array(z.object({
    id: z.string().min(1), updatedAt: z.string().datetime(), categoryId: z.string().min(1), path: z.string().min(1)
  }).strict()).min(1).max(suggestionBatchSize)
}).strict();

export async function applyCategories(inputData: z.input<typeof input>) {
  const parsed = input.safeParse(inputData);
  if (!parsed.success) return "Check your selections and try again.";
  const { selections, after, archived } = parsed.data;
  try {
    await saveReviewedCategories(selections);
  } catch (cause) {
    if (cause instanceof StaleCategoryReview) return "An expense or category changed. Nothing was applied. Refresh and review again.";
    throw cause;
  }

  for (const path of ["/dashboard", "/review", "/transactions", "/categorize", "/categorize/assistant", "/categories", "/reports/monthly"]) {
    revalidatePath(path);
  }
  const params = new URLSearchParams({ after, saved: String(selections.length) });
  if (archived) params.set("archived", "1");
  redirect(`/categorize/assistant?${params}`);
}

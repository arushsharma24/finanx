import { randomUUID } from "node:crypto";

import { prisma } from "@/lib/prisma";
import { suggestibleExpense } from "@/lib/finance/categorization-queue";
import { categoryLabel, categoryWithParent } from "@/lib/finance/category-paths";
import { toPaise } from "@/lib/finance/contributions";
import { ledgerDescriptionFilter } from "@/lib/finance/queries";
import { saveReviewedCategories, type CategorySelection } from "@/lib/finance/review-categories";

import type { scopedLedger } from "./chat-ledger";
import { maxReviewRows, type ChatReply } from "./chat-types";

const runtime = globalThis as typeof globalThis & {
  finanxChatPreviews?: Map<string, { expires: number; selections: Map<string, CategorySelection> }>;
};
const previews = runtime.finanxChatPreviews ??= new Map();
const previewLifetime = 15 * 60 * 1000;
const previewLimit = 64;

function categoryKey(name: string) {
  return name.trim().toLowerCase().replace(/\s*[>›]\s*/g, " › ");
}

export async function previewCategoryChange(
  ledger: ReturnType<typeof scopedLedger>, search: string, target: string, uncategorized = false
): Promise<ChatReply> {
  const options = await prisma.category.findMany({ where: { active: true }, ...categoryWithParent });
  const candidates = options.filter(category => categoryKey(categoryLabel(category)!) === categoryKey(target));
  if (candidates.length !== 1) {
    return { message: `“${target}” does not match a single active category. Use its full name as shown in Categories.` };
  }
  const category = candidates[0];
  const path = categoryLabel(category)!;
  const rows = await prisma.transaction.findMany({
    where: { ...suggestibleExpense, date: ledger.date, ...(uncategorized && { categoryId: null }),
      AND: [ledgerDescriptionFilter(search), { OR: [{ categoryId: null }, { categoryId: { not: category.id } }] }]
    },
    select: { id: true, updatedAt: true, date: true, amount: true, displayName: true, rawDescription: true,
      category: categoryWithParent, account: { select: { name: true } } },
    orderBy: [{ date: "desc" }, { id: "desc" }], take: maxReviewRows + 1
  });
  if (!rows.length) {
    return { message: `I found no eligible ${uncategorized ? "uncategorized " : ""}expenses matching “${search}” in ${ledger.label}. Your manual decisions are protected.` };
  }

  const batch = rows.slice(0, maxReviewRows);
  const now = Date.now();
  for (const [key, entry] of previews) {
    if (entry.expires <= now) previews.delete(key);
  }
  const oldest = previews.keys().next().value;
  if (previews.size >= previewLimit && oldest) previews.delete(oldest);
  const token = randomUUID();
  previews.set(token, {
    expires: now + previewLifetime,
    selections: new Map(batch.map(({ id, updatedAt }) => [id, { id, updatedAt: updatedAt.toISOString(), categoryId: category.id, path }]))
  });
  return {
    message: "Select the expenses you want to categorize, then apply the selection.",
    preview: {
      token, category: path, match: search, more: rows.length > batch.length,
      rows: batch.map(row => ({
        id: row.id, date: row.date.toISOString(), amount: toPaise(row.amount) / 100,
        label: row.displayName ?? row.rawDescription, account: row.account.name,
        category: categoryLabel(row.category) ?? "Uncategorized"
      }))
    }
  };
}

export async function applyChatPreview(token: string, ids: string[]) {
  const review = previews.get(token);
  if (!review || review.expires <= Date.now()) {
    previews.delete(token);
    return null;
  }
  const selected = [...new Set(ids)].map(id => review.selections.get(id));
  if (!selected.length || selected.some(row => !row)) return null;
  previews.delete(token);
  await saveReviewedCategories(selected.filter(row => row !== undefined));
  return selected.length;
}

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { isCategoryType } from "@/lib/finance/category-paths";
import { prisma } from "@/lib/prisma";

export async function updateCategoryType(formData: FormData) {
  const id = formData.get("id");
  const transactionType = formData.get("transactionType");
  if (typeof id !== "string" || typeof transactionType !== "string" || !isCategoryType(transactionType)) {
    redirect("/categories?edit=1&issue=type");
  }
  await prisma.category.updateMany({ where: { id, active: true, parentCategoryId: null }, data: { transactionType } });
  for (const path of ["/categories", "/transactions", "/categorize", "/categorize/assistant"]) revalidatePath(path);
}

export async function updateCategoryTarget(formData: FormData) {
  const id = formData.get("id");
  const value = formData.get("expected");
  if (typeof id !== "string" || typeof value !== "string") return;
  const expected = value.trim();
  if (expected && !/^\d{1,12}(?:\.\d{1,2})?$/.test(expected)) redirect("/categories?issue=target");
  await prisma.category.updateMany({ where: { id, active: true }, data: { expectedMonthlyAmount: expected || null } });
  for (const path of ["/categories", "/dashboard", "/reports/monthly"]) revalidatePath(path);
}

export async function deleteUnusedCategory(formData: FormData) {
  const id = formData.get("confirmDelete");
  if (typeof id !== "string" || !id) return;

  // Check every reference in the DELETE itself. An import or rule may have
  // started using the category since the user opened the page.
  const { count } = await prisma.category.deleteMany({
    where: {
      id, active: true, expectedMonthlyAmount: null,
      children: { none: {} }, transactions: { none: {} }, rules: { none: {} },
      monthlyAdjustments: { none: {} }, sharedAdjustments: { none: {} }
    }
  });
  if (!count) redirect("/categories?edit=1&issue=protected");
  for (const path of [
    "/categories", "/dashboard", "/reports/monthly", "/transactions", "/rules", "/review",
    "/import", "/categorize", "/categorize/assistant", "/settings/playground"
  ]) revalidatePath(path);
}

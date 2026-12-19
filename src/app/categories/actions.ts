"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { prisma } from "@/lib/prisma";

export async function updateCategoryTarget(formData: FormData) {
  const id = formData.get("id");
  const value = formData.get("expected");
  if (typeof id !== "string" || typeof value !== "string") return;
  const expected = value.trim();
  if (expected && !/^\d{1,12}(?:\.\d{1,2})?$/.test(expected)) redirect("/categories?issue=target");
  await prisma.category.updateMany({ where: { id, active: true }, data: { expectedMonthlyAmount: expected || null } });
  for (const path of ["/categories", "/dashboard", "/reports/monthly"]) revalidatePath(path);
}

"use server";

import { revalidatePath } from "next/cache";

import { resolveImportMonth, getImportCoverage } from "@/lib/finance/import-coverage";
import { prisma } from "@/lib/prisma";

export async function updateImportReview(formData: FormData) {
  const accountId = formData.get("accountId");
  const month = formData.get("month");
  const decision = formData.get("decision");
  if (typeof accountId !== "string" || typeof month !== "string" || resolveImportMonth(month).selected !== month) return;

  if (decision === "no_activity" && month === resolveImportMonth().current) return;

  const reviewedAt = new Date();
  const account = (await getImportCoverage(month)).find((source) => source.id === accountId);
  if (!account) return;

  if (decision === "clear") {
    await prisma.monthImportReview.deleteMany({ where: { accountId, month } });
  } else if ((decision === "review" && account.files.length > 0 && account.canReview) || (decision === "no_activity" && !account.files.length)) {
    const review = { noActivity: decision === "no_activity", reviewedAt };
    await prisma.monthImportReview.upsert({
      where: { accountId_month: { accountId, month } },
      create: { accountId, month, ...review },
      update: review
    });
  }
  revalidatePath("/import");
  revalidatePath("/dashboard");
  revalidatePath("/review");
  revalidatePath("/reports/monthly");
}

export async function reviewCleanCoverage(formData: FormData) {
  const month = formData.get("month");
  if (typeof month !== "string" || resolveImportMonth(month).selected !== month || month === resolveImportMonth().current) return;
  const reviewedAt = new Date();
  const ready = (await getImportCoverage(month)).filter((account) => account.batchReady);
  await prisma.$transaction(ready.map(({ id: accountId }) => prisma.monthImportReview.upsert({
    where: { accountId_month: { accountId, month } },
    create: { accountId, month, noActivity: false, reviewedAt },
    update: { noActivity: false, reviewedAt }
  })));
  for (const path of ["/import", "/dashboard", "/review", "/reports/monthly"]) revalidatePath(path);
}

"use server";

import { Prisma } from "@prisma/client";
import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { toPaise } from "@/lib/finance/contributions";
import { prisma } from "@/lib/prisma";

function text(form: FormData, key: string) {
  const value = form.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function validPositive(value: string, pattern: RegExp) {
  return pattern.test(value) && new Prisma.Decimal(value).gt(0);
}

function returnTo(id: string, issue?: string) {
  const path = `/transactions/investments/${encodeURIComponent(id)}`;
  revalidatePath(path);
  revalidatePath("/portfolio");
  revalidatePath("/transactions");
  redirect((issue ? `${path}?issue=${issue}` : path) as Route);
}

export async function addInvestmentAllocation(form: FormData) {
  const id = text(form, "id");
  const fund = text(form, "fund");
  const amount = text(form, "amount");
  const units = text(form, "units");
  const nav = text(form, "nav");
  const folio = text(form, "folio");
  const dateValue = text(form, "allottedOn");
  const allottedOn = dateValue ? new Date(`${dateValue}T00:00:00Z`) : null;
  if (!fund || fund.length > 120 || folio.length > 80 || !validPositive(amount, /^\d{1,12}(?:\.\d{1,2})?$/)
    || [units, nav].some((value) => value && !validPositive(value, /^\d{1,12}(?:\.\d{1,8})?$/))
    || (allottedOn && (!Number.isFinite(allottedOn.getTime()) || allottedOn.toISOString().slice(0, 10) !== dateValue))) {
    returnTo(id, "invalid");
  }

  const issue = await prisma.$transaction(async (db) => {
    const row = await db.transaction.findUnique({
      where: { id, portfolioEntries: { none: {} } }, select: { amount: true, type: true, direction: true, investmentAllocations: { select: { amount: true } } }
    });
    if (!row || row.type !== "investment" || row.direction !== "outflow") return "contribution";
    const allocated = row.investmentAllocations.reduce((sum, item) => sum + toPaise(item.amount), 0);
    if (allocated + toPaise(amount) > toPaise(row.amount)) return "amount";

    await db.investmentAllocation.create({
      data: { contributionId: id, fund, amount, folio: folio || null, units: units || null, nav: nav || null, allottedOn }
    });
    return undefined;
  });
  returnTo(id, issue);
}

export async function removeInvestmentAllocation(form: FormData) {
  const id = text(form, "id");
  await prisma.investmentAllocation.deleteMany({ where: { contributionId: id, id: text(form, "allocation") } });
  returnTo(id);
}

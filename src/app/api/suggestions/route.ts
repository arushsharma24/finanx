import type { NextRequest } from "next/server";
import { z } from "zod";

import { categoryPrompt } from "@/lib/ai/category-benchmark";
import { checkRequest, error, inferenceError } from "@/lib/ai/http";
import { runStructured } from "@/lib/ai/inference";
import { maxPromptBytes } from "@/lib/ai/playground";
import { modelProfiles, profileCookie, readProfiles } from "@/lib/ai/profiles";
import { availableProfiles } from "@/lib/ai/server-profiles";
import { suggestibleExpense } from "@/lib/finance/categorization-queue";
import { categoryContext } from "@/lib/finance/category-context";
import { categoryOptions, categoryTypeWhere } from "@/lib/finance/category-paths";
import { detectTransactionType } from "@/lib/finance/normalize";
import { prisma } from "@/lib/prisma";

const input = z.object({
  id: z.string().min(1), updatedAt: z.string().datetime(), profile: modelProfiles.keyof()
}).strict();

const suggestion = z.object({
  category: z.string(), reason: z.string().trim().min(1).max(240)
}).strict();

export async function POST(request: NextRequest) {
  const rejected = checkRequest(request);
  if (rejected) return rejected;
  const body = input.safeParse(await request.json().catch(() => null));
  if (!body.success) return error("Invalid expense request.", 400);

  const { id, updatedAt, profile } = body.data;
  const row = await prisma.transaction.findFirst({
    where: { ...suggestibleExpense, id, updatedAt: new Date(updatedAt) },
    select: {
      id: true, accountId: true, date: true, direction: true, amount: true,
      normalizedDescription: true, rawDescription: true, displayName: true, notes: true
    }
  });
  if (!row) return error("Expense changed or is no longer eligible. Refresh the page.", 409);

  const options = categoryOptions(await prisma.category.findMany({
    where: { active: true, ...categoryTypeWhere("expense") }, select: { id: true, name: true, parentCategoryId: true }
  }));
  const choices = options.map(option => option.name);
  if (!choices.length || new Set([...choices, "REVIEW"]).size !== choices.length + 1) {
    return error("Add unique active categories before requesting suggestions.", 409);
  }
  const description = [row.rawDescription, row.displayName && "Label: " + row.displayName, row.notes && "User note: " + row.notes]
    .filter(Boolean).join("\n");
  const { confirmedCategories, possibleRefunds } = await categoryContext(row, new Map(options.map(({ id, name }) => [id, name])));
  const amountInr = Number(row.amount);
  const eligibleForFallback = amountInr > 0 && amountInr <= 25 && !confirmedCategories.length && !possibleRefunds.length &&
    detectTransactionType({ description: row.rawDescription, direction: row.direction }) === "expense" &&
    !/\b(?:transfer|refund|reversal|chargeback|repayment|reimbursement|settlement)\b/i.test(description);
  const fallbackCategory = eligibleForFallback
    ? ["Miscellaneous", "Other"].find(name => choices.includes(name)) : undefined;
  const prompt = categoryPrompt(choices, description, "outflow", true, {
    amountInr, confirmedCategories, fallbackCategory
  });
  if (Buffer.byteLength(prompt) > maxPromptBytes) return error("Too much text for one suggestion. Review manually.", 422);

  try {
    const value = request.cookies.get(profileCookie)?.value;
    const profiles = profile === "deep" ? await availableProfiles(value, request.signal) : readProfiles(value);
    const answer = await runStructured({ profile, prompt, schema: suggestion }, profiles, request.signal);
    const usedFallback = answer.category === "REVIEW" && !!fallbackCategory;
    const category = options.find(option => option.name === (usedFallback ? fallbackCategory : answer.category));
    if (!category && answer.category !== "REVIEW") return error("Unrecognized category. Review manually.", 422);
    const reason = usedFallback ? "Small expense with no clear category." : answer.reason;
    return Response.json({ category: category ?? null, reason, possibleRefunds }, { headers: { "Cache-Control": "no-store" } });
  } catch (cause) {
    return inferenceError(request, cause);
  }
}

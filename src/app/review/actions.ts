"use server";

import { randomUUID } from "node:crypto";

import type { Prisma } from "@prisma/client";
import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { resolveImportMonth } from "@/lib/finance/import-coverage";
import { getTypeConflicts, getTypePreview, readTypeChange, type PreviewSelection } from "@/lib/finance/type-review";
import { prisma } from "@/lib/prisma";

function field(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function refresh() {
  for (const path of ["/review", "/dashboard", "/transactions", "/categorize", "/reports/monthly", "/import", "/rules"]) revalidatePath(path);
}

type UndoEntry = { id: string; prior: ReturnType<typeof readTypeChange>; current: ReturnType<typeof readTypeChange> };

export async function applyTypePreview(formData: FormData) {
  const month = resolveImportMonth(field(formData, "month")).selected;
  const id = field(formData, "transaction");
  const selection: PreviewSelection = id ? {
    kind: "transaction", id, type: field(formData, "type"), destination: formData.has("destination") ? field(formData, "destination") : undefined,
    remember: formData.has("remember")
  } : { kind: "conflicts", ids: formData.getAll("selected").filter((value): value is string => typeof value === "string") };
  const batch = await prisma.$transaction(async (db) => {
    const preview = await getTypePreview(month, selection, db);
    if (!preview || preview.token !== field(formData, "token")) return null;

    const batchId = randomUUID();
    const changes: UndoEntry[] = [];
    for (const { row, type, investmentDestination } of preview.edits.values()) {
      const prior = readTypeChange(row);
      const current = {
        type, typeDecision: batchId, investmentDestination,
        settledExpenseId: type === "split_settlement" ? prior.settledExpenseId : null
      };
      await db.transaction.update({ where: { id: row.id, updatedAt: row.updatedAt }, data: current });
      changes.push({ id: row.id, prior, current });
    }
    await db.transactionTypeChange.create({ data: { id: batchId, month, changes: JSON.stringify(changes) } });
    for (const { repayment } of preview.proposals) {
      if (repayment) await db.repaymentLink.create({ data: { bankId: repayment.bank.id, cardId: repayment.card.id, batchId, month } });
    }
    if (preview.rule) await db.scopedTypeRule.create({ data: { ...preview.rule, batchId } });
    return batchId;
  });

  refresh();
  redirect((`/review?month=${month}&${batch ? "applied=" + batch : "notice=stale"}`) as Route);
}

export async function undoTypePreview(formData: FormData) {
  const month = resolveImportMonth(field(formData, "month")).selected;
  const undone = await prisma.$transaction(async (db) => {
    const batch = await db.transactionTypeChange.findFirst({ where: { id: field(formData, "batch"), month, undoneAt: null } });
    if (!batch) return false;
    const changes = JSON.parse(batch.changes) as UndoEntry[];
    if (!await canRestore(db, changes)) return false;
    await restore(db, changes);
    await db.repaymentLink.deleteMany({ where: { batchId: batch.id } });
    await db.scopedTypeRule.deleteMany({ where: { batchId: batch.id } });
    await db.transactionTypeChange.update({ where: { id: batch.id }, data: { undoneAt: new Date() } });
    return true;
  });
  refresh();
  redirect((`/review?month=${month}&notice=${undone ? "undone" : "undo-unavailable"}`) as Route);
}

async function canRestore(db: Prisma.TransactionClient, entries: UndoEntry[]) {
  for (const { id, current, prior } of entries) {
    if (!await db.transaction.findFirst({ where: { id, ...current }, select: { id: true } })) return false;
    if (prior.settledExpenseId && !await db.transaction.findUnique({ where: { id: prior.settledExpenseId }, select: { id: true } })) return false;
  }
  return true;
}

async function restore(db: Prisma.TransactionClient, entries: UndoEntry[]) {
  for (const { id, current, prior } of entries) {
    await db.transaction.update({ where: { id, ...current }, data: prior });
  }
}

export async function dismissRepayment(formData: FormData) {
  const month = resolveImportMonth(field(formData, "month")).selected;
  const id = field(formData, "proposal");
  await prisma.$transaction(async (db) => {
    const proposal = (await getTypeConflicts(month, db)).find((item) => item.id === id);
    if (proposal?.repayment) {
      const { signature } = proposal.repayment;
      await db.repaymentRejection.upsert({ where: { signature }, create: { signature }, update: {} });
    }
  });
  refresh();
  redirect(`/review?month=${month}`);
}

export async function unlinkRepayment(formData: FormData) {
  const month = resolveImportMonth(field(formData, "month")).selected;
  const restored = await prisma.$transaction(async (db) => {
    const pair = await db.repaymentLink.findUnique({ where: { id: field(formData, "pair") }, include: { bank: true, card: true } });
    if (!pair) return false;
    const batch = await db.transactionTypeChange.findUnique({ where: { id: pair.batchId, undoneAt: null } });
    if (!batch) return false;
    const changes = JSON.parse(batch.changes) as UndoEntry[];
    const entries = changes.filter(({ id }) => id === pair.bankId || id === pair.cardId);
    if (entries.length !== 2 || !await canRestore(db, entries)) return false;
    await restore(db, entries);
    await db.repaymentLink.delete({ where: { id: pair.id } });
    const remaining = changes.filter(({ id }) => id !== pair.bankId && id !== pair.cardId);
    await db.transactionTypeChange.update({ where: { id: batch.id }, data: remaining.length ? { changes: JSON.stringify(remaining) } : { undoneAt: new Date() } });
    return true;
  });
  refresh();
  redirect(`/review?month=${month}&notice=${restored ? "undone" : "undo-unavailable"}`);
}

export async function deleteScopedTypeRule(formData: FormData) {
  await prisma.scopedTypeRule.deleteMany({ where: { id: field(formData, "rule") } });
  revalidatePath("/rules");
  revalidatePath("/import");
}

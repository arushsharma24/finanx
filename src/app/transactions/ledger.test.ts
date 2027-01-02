import { readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { prisma } from "@/lib/prisma";
import { bulkUpdateTransactionsAction, resumeExpenseRuleAction, updateTransactionAction } from "@/app/actions";
import { categoriesForType } from "@/lib/finance/category-paths";
import { getTransactionList } from "@/lib/finance/queries";
import { investmentGroup } from "@/lib/finance/destinations";
import { loadLedger } from "./load-ledger";
import { setInvestmentDestination } from "./destination-actions";

const filename = vi.hoisted(() => "ledger-" + crypto.randomUUID() + ".db");
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  const { tmpdir } = await import("node:os");
  return { prisma: new PrismaClient({ datasourceUrl: "file:" + tmpdir() + "/" + filename }) };
});

beforeAll(async () => {
  for (const dir of readdirSync("prisma/migrations", { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()) {
    const sql = readFileSync(join("prisma/migrations", dir, "migration.sql"), "utf8");
    for (const command of sql.split(";")) if (command.trim()) await prisma.$executeRawUnsafe(command);
  }
  const bank = await prisma.account.create({ data: { name: "Bank", type: "bank_account" } });
  const category = await prisma.category.findFirstOrThrow({ where: { name: "Other", parentCategoryId: null } });
  await prisma.transaction.createMany({ data: Array.from({ length: 52 }, (_, i) => ({
    id: String(i), accountId: bank.id, date: new Date("2026-11-01"), amount: 10,
    rawDescription: "Payment", normalizedDescription: "payment", direction: "outflow" as const,
    type: i === 0 ? "investment" as const : "expense" as const,
    categoryId: i === 1 ? category.id : null, confidence: i === 1 ? "low" as const : "manual" as const
  })) });
});

afterAll(async () => {
  await prisma.$disconnect();
  rmSync(join(tmpdir(), filename), { force: true });
});

it("pages only uncategorized rows and keeps totals and edits across pages", async () => {
  const filters = { allDates: true, categoryId: "uncategorized" };
  const first = await getTransactionList(filters);
  expect(first.totals).toHaveLength(51);
  expect(first.transactions).toHaveLength(50);
  const last = await getTransactionList({ ...filters, page: 99, edit: first.transactions[0].id });
  expect(last.page).toBe(2);
  expect(last.editTransaction?.id).toBe(first.transactions[0].id);
  const rows = [...first.transactions, ...last.transactions];
  expect(new Set(rows.map((row) => row.id)).size).toBe(51);
  expect(rows.every((row) => row.categoryId === null)).toBe(true);
  expect((await getTransactionList({ allDates: true, uncertainOnly: true })).transactions.map((row) => row.id)).toEqual(["1"]);
});

it("includes direct and child purchases in a parent filter and keeps sibling filters separate", async () => {
  const dining = await prisma.category.findFirstOrThrow({ where: { name: "Dining", parentCategoryId: null } });
  const child = (name: string) => prisma.category.findFirstOrThrow({ where: { name, parentCategoryId: dining.id } });
  const friends = await child("Friends");
  const family = await child("Family");
  const ids = ["2", "3", "4"];
  try {
    await prisma.$transaction([dining, friends, family].map(({ id }, i) =>
      prisma.transaction.update({ where: { id: ids[i] }, data: { categoryId: id } })
    ));
    const list = (categoryId: string, search = "payment") => getTransactionList({ allDates: true, categoryId, search });
    expect((await list(dining.id)).transactions.map(row => row.id).sort()).toEqual(ids);
    expect((await list(dining.id, "missing")).totals).toHaveLength(0);
    const filtered = await list(friends.id);
    expect(filtered.totals).toHaveLength(1);
    expect(filtered.transactions[0]).toMatchObject({ id: "3", category: { name: "Friends", parentCategory: { name: "Dining" } } });
  } finally {
    await prisma.transaction.updateMany({ where: { id: { in: ids } }, data: { categoryId: null } });
  }
});

it("requires an active replacement and only resumes paused expense rules", async () => {
  const old = await prisma.category.create({ data: { name: "Legacy", active: false } });
  const dining = await prisma.category.findFirstOrThrow({ where: { name: "Dining", parentCategoryId: null } });
  const form = new FormData();
  for (const transactionType of ["expense", "transfer"] as const) {
    const rule = await prisma.categorizationRule.create({
      data: { transactionType, categoryId: old.id, matchText: "shop", matchType: "exact", active: false }
    });
    form.set("id", rule.id);
    form.set("categoryId", old.id);
    await expect(resumeExpenseRuleAction(form)).rejects.toThrow("no longer available");
    form.set("categoryId", dining.id);
    await resumeExpenseRuleAction(form);
    const result = await prisma.categorizationRule.findUniqueOrThrow({ where: { id: rule.id } });
    expect(result.active).toBe(transactionType === "expense");
    expect(result.categoryId).toBe(transactionType === "expense" ? dining.id : old.id);
  }
});

it("assigns and resets a destination independently of category and amount", async () => {
  const form = new FormData();
  form.set("id", "0");
  for (const destination of ["Pension", ""]) {
    form.set("destination", destination);
    await setInvestmentDestination(form);
    const row = await prisma.transaction.findUniqueOrThrow({ where: { id: "0" } });
    expect(investmentGroup(row.investmentDestination, row.rawDescription)).toBe(destination || "Unassigned");
    expect(row.categoryId).toBeNull();
    expect(Number(row.amount)).toBe(10);
  }
  form.set("id", "1");
  await expect(setInvestmentDestination(form)).rejects.toMatchObject({ code: "P2025" });
});

it("opens the editor with more than a thousand expenses and excludes the current settlement", async () => {
  const purchase = await prisma.transaction.findUniqueOrThrow({ where: { id: "1" } });
  await prisma.transaction.createMany({ data: Array.from({ length: 1_100 }, () => ({
    accountId: purchase.accountId, date: purchase.date, amount: 10,
    rawDescription: "Purchase", normalizedDescription: "purchase", direction: "outflow" as const, type: "expense" as const
  })) });
  const credit = {
    accountId: purchase.accountId, date: purchase.date, rawDescription: "Settlement", normalizedDescription: "settlement",
    direction: "inflow" as const, type: "split_settlement" as const, settledExpenseId: purchase.id
  };
  const current = await prisma.transaction.create({ data: { ...credit, amount: 2 } });
  await prisma.transaction.create({ data: { ...credit, amount: 3 } });
  const ledger = await loadLedger({ month: "2026-11", edit: current.id });
  expect(ledger.editTransaction?.id).toBe(current.id);
  expect(ledger.expenses).toHaveLength(1151);
  expect(ledger.expenses.find(({ id }) => id === purchase.id)?.splitSettlements.map(({ amount }) => Number(amount))).toEqual([3]);
});

it("inherits category types and rejects incompatible edits while preserving existing assignments", async () => {
  const dividends = await prisma.category.findFirstOrThrow({ where: { name: "Dividends" } });
  const investments = await prisma.category.create({ data: { name: "Investing", transactionType: "investment" } });
  const funds = await prisma.category.create({ data: { name: "Funds", parentCategoryId: investments.id } });
  const expense = await prisma.transaction.findUniqueOrThrow({ where: { id: "1" } });
  const { typedCategories } = await loadLedger({});

  expect(categoriesForType(typedCategories, "income").map(({ id }) => id)).toEqual([dividends.id]);
  expect(categoriesForType(typedCategories, "investment").map(({ id }) => id)).toEqual([investments.id, funds.id]);
  expect(categoriesForType(typedCategories, "expense").some(({ id }) => id === expense.categoryId)).toBe(true);
  expect(categoriesForType(typedCategories, "refund")).toEqual(categoriesForType(typedCategories, "expense"));

  const edit = new FormData();
  for (const [key, value] of Object.entries({
    id: "1", date: "2026-11-01", accountId: expense.accountId, amount: "10", direction: "outflow",
    rawDescription: "Payment", type: "expense", categoryId: funds.id
  })) edit.set(key, value);
  await expect(updateTransactionAction(edit)).rejects.toThrow("Choose an active category for this transaction type.");
  expect((await prisma.transaction.findUniqueOrThrow({ where: { id: "1" } })).categoryId).toBe(expense.categoryId);

  const bulk = new FormData();
  bulk.set("bulkAction", "setCategory");
  bulk.set("bulkCategoryId", funds.id);
  bulk.set("ids", "0,1");
  await expect(bulkUpdateTransactionsAction(bulk)).rejects.toThrow("fits all selected transactions");
  expect((await prisma.transaction.findUniqueOrThrow({ where: { id: "0" } })).categoryId).toBeNull();

  await prisma.transaction.update({ where: { id: "1" }, data: { categoryId: dividends.id } });
  edit.set("categoryId", dividends.id);
  await expect(updateTransactionAction(edit)).rejects.toMatchObject({ digest: expect.stringContaining("NEXT_REDIRECT") });
  expect((await prisma.transaction.findUniqueOrThrow({ where: { id: "1" } })).categoryId).toBe(dividends.id);

  edit.set("categoryId", funds.id);
  edit.set("type", "investment");
  await expect(updateTransactionAction(edit)).rejects.toMatchObject({ digest: expect.stringContaining("NEXT_REDIRECT") });
  expect(await prisma.transaction.findUniqueOrThrow({ where: { id: "1" } })).toMatchObject({ categoryId: funds.id, type: "investment" });
});

import { readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { revalidatePath } from "next/cache";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { prisma } from "@/lib/prisma";
import { deleteUnusedCategory, updateCategoryTarget } from "./actions";

const filename = vi.hoisted(() => "categories-" + crypto.randomUUID() + ".db");
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  const { tmpdir } = await import("node:os");
  return { prisma: new PrismaClient({ datasourceUrl: "file:" + tmpdir() + "/" + filename }) };
});

beforeAll(() => {
  const db = new DatabaseSync(join(tmpdir(), filename));
  try {
    for (const dir of readdirSync("prisma/migrations").filter(name => /^\d/.test(name)).sort()) {
      db.exec(readFileSync(join("prisma/migrations", dir, "migration.sql"), "utf8"));
    }
  } finally {
    db.close();
  }
});

afterAll(async () => {
  await prisma.$disconnect();
  rmSync(join(tmpdir(), filename), { force: true });
});

function confirmation(id: string) {
  const form = new FormData();
  form.set("confirmDelete", id);
  return form;
}

async function expectProtected(form: FormData) {
  await expect(deleteUnusedCategory(form)).rejects.toMatchObject({ digest: expect.stringContaining("issue=protected") });
  expect(await prisma.category.count({ where: { id: String(form.get("confirmDelete")) } })).toBe(1);
}

it("requires confirmation and protects a parent until its last child is removed", async () => {
  const parent = await prisma.category.create({ data: { name: "Test" } });
  const child = await prisma.category.create({ data: { name: "Child", parentCategoryId: parent.id } });
  await expectProtected(confirmation(parent.id));
  await deleteUnusedCategory(new FormData());
  expect(await prisma.category.count({ where: { parentCategoryId: parent.id } })).toBe(1);
  await deleteUnusedCategory(confirmation(child.id));
  await deleteUnusedCategory(confirmation(parent.id));
  expect(await prisma.category.count({ where: { id: { in: [child.id, parent.id] } } })).toBe(0);
  expect(revalidatePath).toHaveBeenCalledWith("/settings/playground");
  expect(revalidatePath).toHaveBeenCalledWith("/categorize/assistant");
});

it("protects even a zero target until explicitly cleared", async () => {
  const { id } = await prisma.category.create({ data: { name: "Target", expectedMonthlyAmount: 0 } });
  await expectProtected(confirmation(id));
  const form = new FormData();
  form.set("id", id);
  form.set("expected", "");
  await updateCategoryTarget(form);
  await deleteUnusedCategory(confirmation(id));
  expect(await prisma.category.count({ where: { id } })).toBe(0);
});

it("rechecks new references on submit, including paused rules, adjustments and archived labels", async () => {
  const month = { monthStart: new Date("2026-11-01"), monthEnd: new Date("2026-11-30"), amount: 40 };
  const account = await prisma.account.create({ data: { name: "Test", type: "bank_account" } });
  const addReferences = [
    (categoryId: string) => prisma.transaction.create({ data: {
      categoryId, accountId: account.id, amount: 40, date: month.monthStart, type: "expense", direction: "outflow",
      rawDescription: "Lunch", normalizedDescription: "lunch"
    } }),
    (categoryId: string) => prisma.categorizationRule.create({ data: { categoryId, active: false, matchType: "exact", matchText: "lunch" } }),
    (categoryId: string) => prisma.sharedAdjustment.create({ data: { ...month, categoryId, description: "Lunch", adjustmentType: "reduce_expense" } }),
    (categoryId: string) => prisma.monthlyAdjustment.create({ data: { ...month, categoryId, view: "category", label: "Lunch", direction: "outflow", transactionType: "expense" } }),
    (id: string) => prisma.category.update({ where: { id }, data: { active: false } })
  ];
  for (const [index, add] of addReferences.entries()) {
    const { id } = await prisma.category.create({ data: { name: "Protected " + index } });
    const form = confirmation(id);
    await add(id);
    await expectProtected(form);
  }
});

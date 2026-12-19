import { readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { prisma } from "@/lib/prisma";
import { getDashboardData } from "./dashboard";
import { getPeriodFinanceSnapshot } from "./queries";
import { getTypePreview } from "./type-review";

const filename = vi.hoisted(() => "settlements-" + crypto.randomUUID() + ".db");
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  const { tmpdir } = await import("node:os");
  return { prisma: new PrismaClient({ datasourceUrl: "file:" + tmpdir() + "/" + filename }) };
});

beforeAll(async () => {
  const migrations = readdirSync("prisma/migrations", { withFileTypes: true }).filter((d) => d.isDirectory());
  for (const dir of migrations.map((d) => d.name).sort()) {
    const sql = readFileSync(join("prisma/migrations", dir, "migration.sql"), "utf8");
    for (const command of sql.split(";")) if (command.trim()) await prisma.$executeRawUnsafe(command);
  }
  const bank = await prisma.account.create({ data: { name: "Bank", type: "bank_account" } });
  const category = await prisma.category.create({ data: { name: "Rent" } });
  const base = { accountId: bank.id, rawDescription: "Rent", normalizedDescription: "rent" };
  await prisma.transaction.create({ data: {
    ...base, id: "rent", type: "expense", direction: "outflow", date: new Date("2026-12-30"), amount: 35000, categoryId: category.id
  } });
  const credit = { ...base, type: "split_settlement", direction: "inflow", date: new Date("2027-01-01") } as const;
  await prisma.transaction.createMany({ data: [
    { ...credit, id: "repayment", amount: 12000, settledExpenseId: "rent" },
    { ...credit, id: "other", amount: 500 },
    { ...credit, id: "excluded", amount: 200, settledExpenseId: "rent", excludeFromSpending: true }
  ] });
});

afterAll(async () => {
  await prisma.$disconnect();
  rmSync(join(tmpdir(), filename), { force: true });
});

it("nets a January credit against December rent, retaining the January bank date and unlinked credit", async () => {
  const december = await getPeriodFinanceSnapshot("2026-12");
  const january = await getPeriodFinanceSnapshot("2027-01");
  expect(december.transactions.map((row) => row.id)).toEqual(["rent"]);
  expect(january.transactions.map((row) => row.id)).toContain("repayment");
  expect(december.categorySpend.find((row) => row.categoryName === "Rent")?.amount).toBe(23000);
  expect(december.summary).toMatchObject({ expenseTotal: 23000, earnedTotal: 0 });
  expect(january.summary).toMatchObject({ expenseTotal: -500, earnedTotal: 0 });
  const { rows } = await getDashboardData(["2026-12", "2027-01"]);
  expect(rows.map((row) => row.spent)).toEqual([23000, -500]);
  expect(rows.flatMap((row) => row.contributions).filter((item) => item.id === "repayment")).toMatchObject([
    { month: "2026-12", date: new Date("2027-01-01"), category: "Rent", paise: -1200000 }
  ]);
});

it("previews both months when a user reclassifies either side", async () => {
  const credit = await getTypePreview("2027-01", { kind: "transaction", id: "repayment", type: "income" });
  expect(credit?.effects).toMatchObject([
    { month: "2026-12", before: { spent: 2300000 }, after: { spent: 3500000 } },
    { month: "2027-01", before: { spent: -50000, earned: 0 }, after: { spent: -50000, earned: 1200000 } }
  ]);
  const expense = await getTypePreview("2026-12", { kind: "transaction", id: "rent", type: "transfer" });
  expect(expense?.effects).toMatchObject([
    { month: "2026-12", after: { spent: 0 } },
    { month: "2027-01", after: { spent: -1250000 } }
  ]);
});

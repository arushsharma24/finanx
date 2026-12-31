import { readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { applyTypePreview, unlinkRepayment } from "@/app/review/actions";
import { getTypePreview } from "@/lib/finance/type-review";
import { computeContributions, sumContributions } from "@/lib/finance/contributions";
import { createMonthPeriod } from "@/lib/finance/period";
import { getPortfolio } from "@/lib/finance/portfolio";
import { getFinanceSummaryInput } from "@/lib/finance/queries";
import { prisma } from "@/lib/prisma";

import { linkActivity, submitActivity } from "./actions";

const { filename } = vi.hoisted(() => ({ filename: "finanx-test-" + crypto.randomUUID() + ".db" }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  const { tmpdir } = await import("node:os");
  return { prisma: new PrismaClient({ datasourceUrl: "file:" + tmpdir() + "/" + filename }) };
});

beforeAll(async () => {
  for (const folder of readdirSync("prisma/migrations", { withFileTypes: true }).filter((item) => item.isDirectory()).map((item) => item.name).sort()) {
    const sql = readFileSync(join("prisma/migrations", folder, "migration.sql"), "utf8");
    for (const command of sql.split(";")) if (command.trim()) await prisma.$executeRawUnsafe(command);
  }
});
afterAll(async () => {
  await prisma.$disconnect();
  rmSync(join(tmpdir(), filename), { force: true });
});

it("previews, imports, replays and links multiple fills without changing cash or units", async () => {
  const bank = await prisma.transaction.create({ data: {
    date: new Date("2026-11-30"), amount: 900, direction: "outflow", type: "investment",
    account: { create: { name: "Bank", type: "bank_account" } }, rawDescription: "Broker", normalizedDescription: "broker"
  } });
  const totals = async () => sumContributions(computeContributions(await getFinanceSummaryInput(createMonthPeriod("2026-11"))));
  const before = await totals();
  const form = new FormData();
  form.set("source", "indmoney");
  form.set("file", new File([[
    "Date,Symbol,Action,Units,Price,USD/INR,Trade ID", "2026-12-01,ABC,Buy,0.25,20,,A",
    "2026-12-01,ABC,Buy,0.25,20,,B", "2026-12-02,ABC,Quote,,22,80,"
  ].join("\n")], "fills.csv"));
  const preview = await submitActivity(form);
  expect(preview.preview).toHaveLength(3);
  expect(await prisma.portfolioEntry.count()).toBe(0);
  expect(await submitActivity(form, preview.token)).toEqual({ saved: 3 });
  expect((await submitActivity(form)).error).toContain("already recorded");
  const through = new Date("2026-12-31");
  expect((await getPortfolio(through)).paise).toBe(88000);
  const link = new FormData();
  link.set("transaction", bank.id);
  for (const row of await prisma.portfolioEntry.findMany()) {
    link.set("entry", row.id);
    await linkActivity(link);
  }
  expect(await prisma.portfolioEntry.count({ where: { transactionId: bank.id } })).toBe(2);
  expect((await getPortfolio(through)).paise).toBe(88000);
  expect(await totals()).toEqual(before);
  expect(await prisma.transaction.count()).toBe(1);
});

it("previews both months, confirms a self-transfer, and restores both original types on unlink", async () => {
  const month = "2026-10";
  const transfer = { amount: 450, rawDescription: "IMPS REF 123456789012", normalizedDescription: "imps ref 123456789012" };
  const outgoing = await prisma.transaction.create({ data: {
    ...transfer, date: new Date("2026-10-31"), direction: "outflow", type: "expense",
    account: { create: { name: "From", type: "bank_account" } }
  } });
  const incoming = await prisma.transaction.create({ data: {
    ...transfer, date: new Date("2026-11-01"), direction: "inflow", type: "income",
    account: { create: { name: "To", type: "bank_account" } }
  } });
  const id = "self:" + outgoing.id;
  const preview = await getTypePreview(month, { kind: "conflicts", ids: [id] });
  expect(preview?.effects).toMatchObject([
    { month: "2026-10", before: { spent: 45000 }, after: { spent: 0 } },
    { month: "2026-11", before: { earned: 45000 }, after: { earned: 0 } }
  ]);
  const form = new FormData();
  form.set("month", month);
  form.set("selected", id);
  form.set("token", preview!.token);
  await expect(applyTypePreview(form)).rejects.toThrow("NEXT_REDIRECT");
  const pair = await prisma.repaymentLink.findUniqueOrThrow({ where: { bankId: outgoing.id }, include: { bank: true, card: true } });
  expect(pair.cardId).toBe(incoming.id);
  expect([pair.bank.type, pair.card.type]).toEqual(["transfer", "transfer"]);
  form.set("pair", pair.id);
  await expect(unlinkRepayment(form)).rejects.toThrow("NEXT_REDIRECT");
  expect((await prisma.transaction.findUniqueOrThrow({ where: { id: outgoing.id } })).type).toBe("expense");
  expect((await prisma.transaction.findUniqueOrThrow({ where: { id: incoming.id } })).type).toBe("income");
});

it("recognizes a statement's covered month even with no new transactions in that month", async () => {
  const { getDashboardCoverage } = await import("@/lib/finance/import-coverage");
  const file = await prisma.statementImport.create({ data: {
    filename: "overlap.csv", sourceAccount: { create: { name: "Coverage", type: "bank_account" } },
    fileType: "csv", importStatus: "imported", rangeStart: "2026-09-01", rangeEnd: "2026-09-30"
  } });
  const coverage = await getDashboardCoverage(["2026-09"], []);
  expect(coverage.get("2026-09")?.find((account) => account.id === file.sourceAccountId)?.status).toBe("unreviewed");
});

it("remembers an edited layout and reuses it when the header and footer move", async () => {
  const upload = (rows: string[]) => {
    const form = new FormData();
    form.set("source", "indmoney");
    form.set("file", new File([rows.join("\n")], "broker.csv"));
    return form;
  };
  const headers = "Executed,Security,Intent,Shares filled,Fill price";
  const first = upload(["Broker report", headers, "2026-12-01,XYZ,Buy,2,50", "End of trades", "Footer"]);
  const mapping = { date: 0, instrument: 1, action: 2, units: 3, price: 4 };
  const layout = { sheet: "Sheet1", headerRow: 2, mapping, lastRow: 3, stopAt: "End of trades" };
  const count = await prisma.portfolioEntry.count();
  expect((await submitActivity(first, undefined, layout, "inspect")).layout?.columns).toHaveLength(5);
  expect((await submitActivity(first, undefined, { ...layout, stopAt: "" }, "remember")).error).toContain("Last data row");
  expect(await submitActivity(first, undefined, layout, "remember")).toMatchObject({ remembered: true });
  expect(await prisma.portfolioEntry.count()).toBe(count);

  const second = upload([
    "Broker report", "More summary information", headers, "2026-12-02,XYZ,Buy,1,51",
    "2026-12-03,XYZ,Sell,1,52", "End of trades", "Footer"
  ]);
  const preview = await submitActivity(second);
  expect(preview.layout).toMatchObject({ headerRow: 3, saved: true });
  expect(preview.preview).toHaveLength(2);
  expect(await submitActivity(second, preview.token)).toEqual({ saved: 2 });
  expect((await submitActivity(upload(["Broker report", headers.replace("Executed", "New date"), "2026-12-04,XYZ,Buy,1,50"]))).layout)
    .toMatchObject({ saved: false, unmatched: true });
});

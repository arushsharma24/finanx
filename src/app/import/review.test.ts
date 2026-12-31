import { readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import officeCrypto from "officecrypto-tool";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { utils, write } from "xlsx";

import { confirmImportAction, uploadBatchStatementAction } from "@/app/actions";
import { parseImportMetadata } from "@/lib/finance/import";
import { statementReview } from "@/lib/finance/import-review";
import { prisma } from "@/lib/prisma";

const path = vi.hoisted(() => "finanx-review-" + crypto.randomUUID() + ".db");
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(url); } }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  const { tmpdir } = await import("node:os");
  return { prisma: new PrismaClient({ datasourceUrl: "file:" + tmpdir() + "/" + path }) };
});

beforeAll(() => {
  const db = new DatabaseSync(join(tmpdir(), path));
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
  rmSync(join(tmpdir(), path), { force: true });
});

it.each([
  { filename: "protected-card.pdf", accountType: "credit_card", password: " test-pdf-password " },
  { filename: "protected-bank.xlsx", accountType: "bank_account", password: " test-workbook-password " }
] as const)("retries $filename on the same upload without storing the password", async ({ filename, accountType, password }) => {
  const account = await prisma.account.create({ data: { name: "Protected statement test account", type: accountType } });
  let data: Uint8Array<ArrayBuffer>;
  if (filename.endsWith(".pdf")) {
    data = readFileSync(new URL("./fixtures/protected-card.pdf", import.meta.url));
  } else {
    const workbook = utils.book_new();
    utils.book_append_sheet(workbook, utils.aoa_to_sheet([
      ["Date", "Description", "Debit", "Credit"],
      ["2026-11-29", "Test Coffee Shop", 42, ""]
    ]), "Statement");
    const xlsx: Buffer = write(workbook, { type: "buffer", bookType: "xlsx" });
    data = Uint8Array.from(officeCrypto.encrypt(xlsx, { password }));
  }
  const upload = new FormData();
  const id = crypto.randomUUID();
  upload.set("batchId", id);
  upload.set("entry", "1");
  upload.set("sourceAccountId", account.id);
  upload.set("file", new File([data], filename));

  await expect(uploadBatchStatementAction(upload)).resolves.toMatchObject({ needsPassword: true, error: expect.stringContaining("password-protected") });
  upload.set("statementPassword", "wrong");
  await expect(uploadBatchStatementAction(upload)).resolves.toMatchObject({ needsPassword: true, error: expect.stringContaining("incorrect") });
  expect(await prisma.statementImport.count({ where: { batchId: id } })).toBe(0);

  upload.set("statementPassword", password);
  await expect(uploadBatchStatementAction(upload)).resolves.toEqual({ id: id + "-1" });
  const statement = await prisma.statementImport.findUniqueOrThrow({ where: { id: id + "-1" } });
  expect(statement).toMatchObject({ importStatus: "parsed", parsedTransactionCount: 1 });
  expect(JSON.stringify(statement)).not.toContain(password.trim());
});

it("saves reviewed categories and refund links atomically against the current statement", async () => {
  const account = await prisma.account.create({ data: { name: "Card", type: "credit_card" } });
  const dining = await prisma.category.findFirstOrThrow({ where: { name: "Dining" } });
  await prisma.transaction.create({ data: {
    accountId: account.id, date: new Date("2026-10-02"), rawDescription: "Cafe", normalizedDescription: "cafe",
    direction: "outflow", type: "expense", amount: 42, confidence: "manual", categoryId: dining.id
  } });
  const upload = new FormData();
  upload.set("batchId", crypto.randomUUID());
  upload.set("entry", "1");
  upload.set("sourceAccountId", account.id);
  upload.set("file", new File([
    "Date,Description,Amount,Direction\n04/11/2026,Refund Cafe,230,CR\n03/11/2026,Cafe,230,DR\n05/11/2026,Refund Cafe,230,CR"
  ], "statement.csv"));
  const { id } = await uploadBatchStatementAction(upload);
  const statement = await prisma.statementImport.findUniqueOrThrow({ where: { id } });
  const review = await statementReview(account.id, parseImportMetadata(statement.rawMetadata)!);
  expect(review.categories).toMatchObject([{ index: 1, suggestion: { id: dining.id } }]);
  expect(review.refunds).toMatchObject([{ key: "row:0", matches: [{ key: "row:1" }] }, { key: "row:2" }]);

  const confirmation = new FormData();
  confirmation.set("importId", statement.id);
  confirmation.set("category-1", dining.id);
  confirmation.set("refund-0", "row:1");
  confirmation.set("previewVersion", new Date(0).toISOString());
  await expect(confirmImportAction(confirmation)).rejects.toThrow("reconcile=1");
  confirmation.set("previewVersion", statement.updatedAt.toISOString());
  confirmation.set("refund-2", "row:1");
  await expect(confirmImportAction(confirmation)).rejects.toThrow("reconcile=1");
  expect(await prisma.transaction.count({ where: { sourceFileId: id } })).toBe(0);

  confirmation.delete("refund-2");
  await expect(confirmImportAction(confirmation)).rejects.toThrow("#import-workspace");
  const rows = await prisma.transaction.findMany({ where: { sourceFileId: id }, orderBy: { date: "asc" } });
  expect(rows).toMatchObject([
    { type: "expense", confidence: "manual", categoryId: dining.id },
    { type: "refund", refundExpenseId: rows[0].id, categoryId: dining.id },
    { type: "refund", refundExpenseId: null }
  ]);
  expect((await prisma.statementImport.findUniqueOrThrow({ where: { id } })).importStatus).toBe("imported");
});

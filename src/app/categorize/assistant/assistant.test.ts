import { readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { suggestionPage } from "@/lib/finance/categorization-queue";
import { prisma } from "@/lib/prisma";
import { POST } from "@/app/api/suggestions/route";
import { complete } from "@/lib/ai/ollama";
import { applyCategories } from "./actions";

vi.mock("@/lib/ai/ollama", () => ({ complete: vi.fn() }));

const filename = vi.hoisted(() => "assistant-" + crypto.randomUUID() + ".db");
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

const updatedAt = new Date("2026-04-02T13:10:00.000Z");
let dining: string;
let archived: string;

beforeAll(async () => {
  const account = await prisma.account.create({ data: { name: "Private account", type: "bank_account" } });
  dining = (await prisma.category.findFirstOrThrow({ where: { name: "Dining" } })).id;
  archived = (await prisma.category.create({ data: { name: "Old dining", active: false } })).id;
  const purchase = {
    accountId: account.id, date: updatedAt, updatedAt, rawDescription: "DINE IN RESTAURANT",
    normalizedDescription: "meal", notes: "Lunch with friends", amount: 23456, type: "expense" as const,
    direction: "outflow" as const, confidence: "low" as const
  };
  await prisma.transaction.createMany({ data: [
    { ...purchase, id: "meal" }, { ...purchase, id: "second" },
    { ...purchase, id: "legacy", categoryId: archived, confidence: "high" },
    { ...purchase, id: "manual", categoryId: archived, confidence: "manual" },
    { ...purchase, id: "credit", direction: "inflow" }, { ...purchase, id: "refund", type: "refund" },
    { ...purchase, id: "excluded", excludeFromSpending: true }, { ...purchase, id: "transfer", type: "transfer" }
  ] });
});

function request(id: string, origin = "http://localhost") {
  return POST(new NextRequest("http://localhost/api/suggestions", {
    method: "POST", headers: { origin, host: "localhost", "content-type": "application/json" },
    body: JSON.stringify({ id, profile: "fast", updatedAt: updatedAt.toISOString() })
  }));
}

function answer(category: string) {
  vi.mocked(complete).mockResolvedValueOnce({
    content: JSON.stringify({ category, reason: "Lunch with friends" }), truncated: false,
    totalMs: 20, loadMs: 0, inputTokens: 200, outputTokens: 12, tokensPerSecond: 10, loadedBytes: null
  });
}

it("does not submit protected rows or cross-origin requests to the model", async () => {
  for (const id of ["manual", "credit", "refund", "excluded", "transfer"]) expect((await request(id)).status).toBe(409);
  expect((await request("meal", "http://elsewhere.test")).status).toBe(403);
  expect(complete).not.toHaveBeenCalled();
});

it("previews only a full active path using minimal context and leaves the ledger unchanged", async () => {
  answer("Dining › Friends");
  const response = await request("meal");
  expect(await response.json()).toMatchObject({
    category: { name: "Dining › Friends" }, reason: "Lunch with friends",
    possibleRefunds: [{ evidence: "matching description", description: "DINE IN RESTAURANT" }]
  });
  const { prompt } = vi.mocked(complete).mock.calls[0][0];
  expect(prompt).toContain("Lunch with friends");
  expect(prompt).toContain("Gifts › Friends");
  expect(prompt).toContain('"amountInr":23456');
  expect(prompt).not.toMatch(/Private account|Old dining/);
  answer("Old dining");
  expect((await request("meal")).status).toBe(422);
  answer("REVIEW");
  expect(await (await request("legacy")).json()).toMatchObject({ category: null });
  expect(await prisma.transaction.findUnique({ where: { id: "meal" } })).toMatchObject({ confidence: "low", categoryId: null });
});

function decision(id: string) {
  return { id, updatedAt: updatedAt.toISOString(), categoryId: dining, path: "Dining" };
}

it("rolls back the whole approval if a row or category changed and saves only checked rows", async () => {
  const first = decision("meal");
  const batch = { after: "second", archived: false };
  for (const invalid of [decision("manual"), { ...decision("second"), updatedAt: new Date(0).toISOString() },
    { ...decision("second"), path: "Home" }, { ...decision("second"), categoryId: archived, path: "Old dining" }]) {
    expect(await applyCategories({ ...batch, selections: [first, invalid] })).toContain("Nothing was applied");
    expect((await prisma.transaction.findUniqueOrThrow({ where: { id: "meal" } })).categoryId).toBeNull();
  }
  await expect(applyCategories({ ...batch, selections: [first] })).rejects.toMatchObject({ digest: expect.stringContaining("saved=1") });
  expect(await prisma.transaction.findUnique({ where: { id: "meal" } })).toMatchObject({
    categoryId: dining, confidence: "manual", type: "expense", notes: "Lunch with friends"
  });
  expect((await prisma.transaction.findUniqueOrThrow({ where: { id: "second" } })).categoryId).toBeNull();
  expect((await request("meal")).status).toBe(409);
});

it("continues with the next expense whether the last one was approved or skipped", async () => {
  const [row] = await prisma.transaction.findMany(suggestionPage(false, ""));
  await prisma.transaction.createMany({ data: Array.from({ length: 7 }, (_, i) => ({
    accountId: row.accountId, date: new Date("2026-06-01"), rawDescription: "Food",
    normalizedDescription: "food", direction: "outflow" as const, amount: 75, type: "expense" as const,
    confidence: "low" as const, id: "page-" + i
  })) });
  const first = await prisma.transaction.findMany(suggestionPage(false, ""));
  const cursor = first.at(-1)!.id;
  expect(cursor).toBe("page-2");
  const following = () => prisma.transaction.findMany(suggestionPage(false, cursor));
  expect((await following())[0].id).toBe("page-1");
  await prisma.transaction.update({ where: { id: cursor }, data: { confidence: "manual" } });
  expect((await following())[0].id).toBe("page-1");
});

it("uses confirmed payee history and offers the small-expense fallback for ambiguous outflows", async () => {
  const { accountId } = await prisma.transaction.findUniqueOrThrow({ where: { id: "meal" } });
  const payment = {
    accountId, amount: 20, date: updatedAt, updatedAt, type: "expense" as const,
    direction: "outflow" as const
  };
  await prisma.transaction.createMany({ data: [
    { ...payment, id: "small", rawDescription: "UPI S TEST", normalizedDescription: "upi s test" },
    { ...payment, id: "known", rawDescription: "UPI Cab Vendor 12345678", normalizedDescription: "upi cab vendor 12345678" },
    { ...payment, id: "confirmed", rawDescription: "UPI Cab Vendor 23456789", normalizedDescription: "upi cab vendor 23456789", confidence: "manual", categoryId: dining }
  ] });

  answer("REVIEW");
  expect(await (await request("small")).json()).toMatchObject({
    category: { name: "Other" }, reason: "Small expense with no clear category."
  });
  answer("Dining");
  expect(await (await request("known")).json()).toMatchObject({ category: { name: "Dining" } });
  const { prompt } = vi.mocked(complete).mock.calls.at(-1)![0];
  expect(prompt).toContain('"confirmedCategories":[{"category":"Dining","count":1}]');
  expect(prompt).not.toContain("23456789");
  expect(prompt).not.toContain('"fallbackCategory":');
});

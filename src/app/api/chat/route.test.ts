import { readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

import { prisma } from "@/lib/prisma";
import { formatCurrency } from "@/lib/utils";
import { chatModel, chatStreamType, type ChatUpdate } from "@/lib/ai/chat-types";
import { readChatStream } from "@/app/chat/read-chat-stream";
import { POST as apply } from "./apply/route";
import { POST as chat } from "./route";

const filename = vi.hoisted(() => "chat-" + crypto.randomUUID() + ".db");
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  const { tmpdir } = await import("node:os");
  return { prisma: new PrismaClient({ datasourceUrl: "file:" + tmpdir() + "/" + filename }) };
});

let dining: string;
beforeAll(async () => {
  const db = new DatabaseSync(join(tmpdir(), filename));
  try {
    for (const dir of readdirSync("prisma/migrations").filter(name => /^\d/.test(name)).sort()) {
      db.exec(readFileSync(join("prisma/migrations", dir, "migration.sql"), "utf8"));
    }
  } finally {
    db.close();
  }
  dining = (await prisma.category.findFirstOrThrow({ where: { name: "Dining", parentCategoryId: null } })).id;
  const account = await prisma.account.create({ data: { name: "Synthetic checking", type: "bank_account" } });
  const row = {
    accountId: account.id, date: new Date("2024-11-10"), direction: "outflow" as const, type: "expense" as const,
    rawDescription: "Northstar Cafe", normalizedDescription: "northstar cafe", amount: 150.50
  };
  await prisma.transaction.createMany({ data: [
    { ...row, id: "first" }, { ...row, id: "second" },
    { ...row, id: "prior", date: new Date("2024-10-10"), amount: 100 },
    { ...row, id: "manual", categoryId: dining, confidence: "manual" },
    { ...row, id: "transfer", type: "transfer", amount: 1000 }
  ] });
});

afterEach(() => vi.unstubAllGlobals());
afterAll(async () => {
  await prisma.$disconnect();
  rmSync(join(tmpdir(), filename), { force: true });
});

function request(route: string, body: object, origin = "http://localhost", accept = "application/json") {
  return new Request("http://localhost" + route, {
    method: "POST", headers: { origin, accept, host: "localhost", "content-type": "application/json" },
    body: JSON.stringify(body)
  });
}

const input = {
  scope: { view: "month", month: "2024-11" },
  question: "Explain my spending change.",
  history: []
};

const localInfo = { model_info: { "general.architecture": "gemma4" }, capabilities: ["completion", "tools"] };
function generation(name: string, args: object) {
  return { done: true, load_duration: 6e6, prompt_eval_count: 104, eval_count: 20, eval_duration: 1e9,
    message: { role: "assistant", content: "", tool_calls: [{ function: { name, arguments: args, index: 0 } }] } };
}

function ollama(name: string, args: object, info: typeof localInfo & { remote_host?: string } = localInfo, followup?: object) {
  const fetchMock = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ models: [{ name: chatModel, size: 1000, capabilities: ["completion", "tools"] }] }))
    .mockResolvedValueOnce(Response.json(info))
    .mockResolvedValueOnce(Response.json(generation(name, args)));
  if (followup) fetchMock.mockResolvedValueOnce(Response.json(followup));
  fetchMock
    .mockResolvedValueOnce(Response.json({ done: true, message: { role: "assistant", content: "Spending increased." } }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

it("grounds a comparison in exact dashboard figures and reports partial coverage", async () => {
  const fetchMock = ollama("compare_months", { metric: "spent" });
  const response = await chat(request("/api/chat", input));
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ message: "Spending increased.", evidence: {
    detail: expect.stringContaining("Coverage needs review"),
    rows: [["Total", formatCurrency(100), formatCurrency(451.50), "+" + formatCurrency(351.50)],
      ["Uncategorized", formatCurrency(100), formatCurrency(301), "+" + formatCurrency(201)],
      ["Dining", formatCurrency(0), formatCurrency(150.50), "+" + formatCurrency(150.50)]]
  } });
  for (const [url] of fetchMock.mock.calls) expect(url).toMatch(/^http:\/\/127\.0\.0\.1:11434\/api\//);
  expect(String(fetchMock.mock.calls[3][1]?.body)).toContain("compare_months");
});

it("streams actual lookup stages and timings and lets the model investigate large entries for duplicate evidence", async () => {
  const fetchMock = ollama("transactions", { sort: "largest", type: "expense", min_amount: 125 },
    localInfo, generation("check_duplicates", { min_amount: 125 }));
  const response = await chat(request("/api/chat", { ...input, question: "Show large expenses and check for repeated entries." },
    "http://localhost", chatStreamType));
  expect(response.headers.get("content-type")).toContain(chatStreamType);
  const updates: ChatUpdate[] = [];
  const terminal = await readChatStream(response.body!, update => updates.push(update));
  expect(updates.filter(update => update.type === "stage").map(update => update.label)).toEqual([
    "Waiting for local inference", "Checking the local Ollama model", "Interpreting your request",
    "Looking up matching transactions", "Reviewing the results with Gemma", "Checking for repeated ledger entries",
    "Reviewing the results with Gemma"
  ]);
  expect(updates.find(update => update.type === "stats")).toMatchObject({
    stats: { inputTokens: 104, outputTokens: 20, loadMs: 6, generationMs: 1000, tokensPerSecond: 20 }
  });
  expect(terminal).toMatchObject({ type: "result", reply: {
    evidence: { title: "Largest transactions", rows: expect.arrayContaining([
      ["2024-11-10", "Northstar Cafe", "Synthetic checking", "Dining", formatCurrency(-150.50)]
    ]) },
    additionalEvidence: [{ title: "Duplicate check for the largest transactions", rows: expect.arrayContaining([
      ["2024-11-10", "Northstar Cafe", "Synthetic checking", formatCurrency(-150.50), "2", "0"]
    ]) }]
  } });
  expect(String(fetchMock.mock.calls[4][1]?.body)).toContain("Other matching rows");
});

it("streams an error after starting when the local model is unavailable", async () => {
  ollama("overview", {}, { ...localInfo, remote_host: "https://external.example" });
  const response = await chat(request("/api/chat", input, "http://localhost", chatStreamType));
  const updates: ChatUpdate[] = [];
  const terminal = await readChatStream(response.body!, update => updates.push(update));
  expect(updates).toHaveLength(2);
  expect(terminal).toMatchObject({ type: "error", message: expect.stringContaining("unavailable") });
});

it("rejects cross-origin requests and remote models before passing ledger context to Ollama", async () => {
  const fetchMock = ollama("overview", {}, { ...localInfo, remote_host: "https://external.example" });
  expect((await chat(request("/api/chat", input, "https://external.example"))).status).toBe(403);
  expect((await chat(request("/api/chat", input))).status).toBe(503);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it("shows recorded totals over a year while keeping months with no evidence visible", async () => {
  ollama("overview", {});
  const response = await chat(request("/api/chat", {
    ...input, scope: { ...input.scope, view: "year" }, question: "Summarize this year."
  }));
  expect(response.status).toBe(200);
  const { evidence } = await response.json();
  expect(evidence.rows).toHaveLength(13);
  expect(evidence.rows[0]).toEqual(["2024", "Missing", formatCurrency(551.50) + " · Partial", "Missing"]);
  expect(evidence.rows[1]).toEqual(["2024-01", "Missing", "Missing", "Missing"]);
  expect(evidence.rows[11]).toEqual(["2024-11", "Missing", formatCurrency(451.50) + " · Partial", "Missing"]);
});

it("locks previews to the selected month and applies just the explicitly selected, unchanged rows", async () => {
  const plan = { search: "Northstar Cafe", category: "Dining" };
  const question = { ...input, question: "Move Northstar Cafe to Dining." };
  const getPreview = async () => {
    ollama("preview_category", plan);
    const response = await chat(request("/api/chat", question));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.preview.rows.map((row: { id: string }) => row.id)).toEqual(["second", "first"]);
    return body.preview.token as string;
  };
  const category = async (id: string) => (await prisma.transaction.findUniqueOrThrow({ where: { id } })).categoryId;
  const token = await getPreview();
  expect(await category("first")).toBeNull();
  expect((await apply(request("/api/chat/apply", { token, ids: ["prior"] }))).status).toBe(409);
  const applied = await apply(request("/api/chat/apply", { token, ids: ["first"] }));
  expect(await applied.json()).toEqual({ count: 1 });
  expect(await category("first")).toBe(dining);
  expect(await category("second")).toBeNull();
  expect(await category("prior")).toBeNull();
  expect((await apply(request("/api/chat/apply", { token, ids: ["second"] }))).status).toBe(409);
});

it("rolls back an approval when any selected transaction has changed", async () => {
  const { accountId } = await prisma.transaction.findUniqueOrThrow({ where: { id: "second" } });
  await prisma.transaction.createMany({ data: ["stale-a", "stale-b"].map(id => ({
    id, accountId, date: new Date("2024-11-11"), amount: 200, direction: "outflow", type: "expense",
    rawDescription: "Stale Cafe", normalizedDescription: "stale cafe"
  })) });
  ollama("preview_category", { search: "Stale Cafe", category: "Dining" });
  const response = await chat(request("/api/chat", { ...input, question: "Move Stale Cafe to Dining." }));
  const { preview: { token } } = await response.json();
  await prisma.transaction.update({ where: { id: "stale-b" }, data: { notes: "Edited", updatedAt: new Date("2024-12-01") } });
  expect((await apply(request("/api/chat/apply", { token, ids: ["stale-a", "stale-b"] }))).status).toBe(409);
  expect((await prisma.transaction.findUniqueOrThrow({ where: { id: "stale-a" } })).categoryId).toBeNull();
});

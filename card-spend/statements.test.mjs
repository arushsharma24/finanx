import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import xlsx from "xlsx";
import { readStatements } from "./statements.mjs";
import { extractHdfcPdfPage } from "./hdfc-pdf.mjs";
import { financialYear, periodMonths, summarize } from "./web/report.js";

test("rereads card folders, handles Indian dates and credits, and matches overlapping exports", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "card-spend-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const folder = join(root, "first-card");
  await mkdir(folder);
  await writeFile(join(folder, "card.json"), JSON.stringify({ name: "Test Card", parser: "table" }));
  const headers = "Transaction Date,Description,Amount,CR/DR\n";
  const charge = '13/04/2026,Grocer,"1,234.50",DR\n';
  await writeFile(join(folder, "april.csv"), "Example statement\n" + headers + charge + charge
    + "14/04/2026,Payment received,2500,CR\n15/04/2026,Merchant refund,34.50,CR\n"
    + "16/04/2026,Other credit,5,CR\n31/04/2026,Invalid,9,DR\n");
  await writeFile(join(folder, "overlap.csv"), headers + charge);
  const [card] = await readStatements(root);
  assert.equal(card.name, "Test Card");
  assert.deepEqual(card.months, { "2026-04": { charges: 246900, refunds: 3450, unclassified: 1, excluded: 1, rows: 5 } });
  assert.equal(card.files[0].skipped, 1);
  assert.equal(card.files[1].duplicates, 1);
  await rm(join(folder, "april.csv"));
  const [updated] = await readStatements(root);
  assert.equal(updated.months["2026-04"].charges, 123450);
});

test("reads a selected Excel worksheet with mapped headers and signed amounts", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "card-spend-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const folder = join(root, "excel");
  await mkdir(folder);
  await writeFile(join(folder, "card.json"), JSON.stringify({
    parser: "table",
    sheet: "Ledger",
    positiveMeans: "credit",
    refundContains: ["merchant adjustment"],
    columns: { date: "Booked", description: "Detail", amount: "Billed" }
  }));
  const book = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(book, xlsx.utils.aoa_to_sheet([["Summary"]]), "Summary");
  xlsx.utils.book_append_sheet(book, xlsx.utils.aoa_to_sheet([
    ["Booked", "Detail", "Billed"],
    [new Date("2026-03-31T00:00:00Z"), "Hotel", -2000],
    ["2026-04-01", "Merchant adjustment", 500]
  ]), "Ledger");
  await writeFile(join(folder, "export.xlsx"), xlsx.write(book, { type: "buffer", bookType: "xlsx" }));
  const [card] = await readStatements(root);
  assert.equal(card.months["2026-03"].charges, 200000);
  assert.equal(card.months["2026-04"].refunds, 50000);
  assert.equal(card.files[0].skipped, 0);

  const months = periodMonths("rolling", "2026-04");
  assert.equal(months[0], "2025-05");
  assert.equal(months.at(-1), "2026-04");
  const rolling = summarize([card, { months: {} }], months);
  assert.equal(rolling.monthsWithRows, 2);
  assert.deepEqual(rolling.cardTotals, [150000, null]);
  assert.equal(rolling.rows[0].net, null);
  assert.equal(rolling.rows.at(-1).net, -50000);
  assert.equal(summarize([card], periodMonths("calendar", "2026")).cardTotals[0], 150000);
  assert.equal(summarize([card], periodMonths("financial", financialYear("2026-03"))).cardTotals[0], 200000);
});

test("reads HDFC billed workbooks with packed rows and comma-split amounts", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "card-spend-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const folder = join(root, "hdfc");
  await mkdir(folder);
  await writeFile(join(folder, "card.json"), JSON.stringify({ parser: "hdfc-billed-excel" }));
  const header = "Transaction type~|~Primary / Addon Customer Name~|~DATE~|~Description~|~AMT~|~Debit /Credit~|~REWARDS~|~";
  const record = (date, description, amount, direction = "") =>
    ["Domestic", "Example customer", date + " 12:34:56", description, amount, direction, "", ""].join("~|~");
  const rows = [
    ["Account Summary~|~Amount"],
    ["Statement Date~|~12/11/2026"],
    ["Domestic / International Transactions"],
    [header],
    record("31/10/2026", "Example Shop, Pune", "1,234.56").split(","),
    [record("01/11/2026", "AUTOPAY THANK YOU", "2500.00", "Cr")],
    [record("02/11/2026", "FUEL SURCHARGE WAIVER", "12.34", "Cr")],
    [record("03/11/2026", "Credit with no label", "50.00", "Cr")],
    [record("04/11/2026", "Unreadable amount", "?", "Dr")],
    ["Reward Points Summary"],
    [record("05/11/2026", "Outside transaction section", "999.00")]
  ];
  const book = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(book, xlsx.utils.aoa_to_sheet(rows), "Billed");
  await writeFile(join(folder, "billed.xlsx"), xlsx.write(book, { type: "buffer", bookType: "xlsx" }));

  const [card] = await readStatements(root);
  assert.deepEqual(card.files, [{ name: "billed.xlsx", rows: 4, skipped: 1, duplicates: 0 }]);
  assert.deepEqual(card.months, {
    "2026-10": { charges: 123456, refunds: 0, unclassified: 0, excluded: 0, rows: 1 },
    "2026-11": { charges: 0, refunds: 1234, unclassified: 1, excluded: 1, rows: 3 }
  });
});

test("HDFC PDF parses date and signed amount columns by page position", () => {
  const item = (str, x, y) => ({ str, transform: [1, 0, 0, 1, x, y] });
  const result = extractHdfcPdfPage([
    item("Domestic Transactions", 26, 585),
    item("DATE & TIME", 26, 570),
    item("TRANSACTION DESCRIPTION", 149, 570),
    item("AMOUNT", 522, 570),
    item("PI", 564, 570),
    item("1,234.56", 525, 556),
    item("Example Shop", 149, 556),
    item("01/10/2026| 12:20", 26, 556),
    item("C", 520, 556),
    item("transaction label outside description", 126, 556),
    item("02/10/2026| 09:01", 26, 542),
    item("FUEL SURCHARGE WAIVER", 149, 542),
    item("+", 526, 542),
    item("C", 532, 542),
    item("5.50", 537, 542),
    item("03/10/2026| 01:23", 26, 528),
    item("Amount unreadable", 149, 528),
    item("International Transactions", 26, 514),
    item("04/10/2026| 07:00", 26, 500),
    item("Outside domestic table", 149, 500),
    item("999.00", 537, 500)
  ]);
  assert.deepEqual(result, { foundTable: true, skipped: 1, rows: [
    ["01/10/2026", "Example Shop", "1,234.56", "dr"],
    ["02/10/2026", "FUEL SURCHARGE WAIVER", "5.50", "cr"]
  ] });
});

test("a card without card.json reports the missing parser and counts no statements", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "card-spend-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const folder = join(root, "missing-config");
  await mkdir(folder);
  await writeFile(join(folder, "statement.csv"), "Date,Description,Amount\n01/10/2026,Example,12.34\n");
  const [card] = await readStatements(root);
  assert.deepEqual(card.months, {});
  assert.match(card.alerts[0], /card\.json.*parser/);
});

import { expect, it } from "vitest";

import { extractIciciPdfPage } from "./icici-pdf";
import { buildImportPreview, detectColumnMapping } from "./import";
import { pageLines } from "./pdf-text";

function item(str: string, x: number, y: number, width = 0) {
  return { str, transform: [1, 0, 0, 1, x, y], width };
}

function header(offset = 0) {
  return [
    item("Date", 30 + offset, 100),
    item("SerNo.", 120 + offset, 100),
    item("Transaction Details", 180 + offset, 100),
    item("Reward", 380, 100),
    item("Amount (in`)", 520, 100, 36)
  ];
}

it("reads combined ICICI card sections and a continuation page without duplicating PDF text", () => {
  const first = extractIciciPdfPage(pageLines([
    ...header(),
    item("1111XXXXXXXX2222", 30, 95),
    item("29/11/2026", 30, 90),
    item("29/11/2026", 30.5, 90),
    item("12345", 112, 90),
    item("Coffee Shop", 180, 90),
    item("Coffee Shop", 180.5, 90),
    item("12.00", 465, 90, 30),
    item("B,DGG.GG", 526, 90, 30),
    item("2,500.00", 524, 90, 32),
    item("3333XXXXXXXX4444", 30, 85),
    item("01/12/2026", 30, 80),
    item("12346", 112, 80),
    item("BBPS Payment received", 180, 80),
    item("1,00,321.00", 503, 80, 42),
    item("CR", 548, 80, 8)
  ]));
  const continuation = extractIciciPdfPage(pageLines([
    ...header(15),
    item("02/12/2026", 45, 90),
    item("12347", 127, 90),
    item("Groceries", 195, 90),
    item("100.00", 530, 90, 26),
    item("02/12/2026", 45, 80),
    item("12348", 127, 80),
    item("Unreadable amount", 195, 80),
    item("A.GG", 530, 80, 26)
  ]));
  const headers = ["Date", "Description", "Amount", "Direction"];
  const preview = buildImportPreview({
    rawData: { headers, rows: [...first.rows, ...continuation.rows] },
    mapping: detectColumnMapping(headers),
    accountType: "credit_card",
    accountId: "combined-card-account",
    rules: [],
    existingTransactions: []
  });

  expect(first.skipped).toBe(0);
  expect(continuation.skipped).toBe(1);
  expect(continuation.issues).toEqual([{
    line: 3,
    reason: "Could not read the PDF amount",
    text: "02/12/2026 · Unreadable amount · A.GG"
  }]);
  expect(preview.map(({ rawDescription, amount, direction, type }) => [rawDescription, amount, direction, type])).toEqual([
    ["Coffee Shop", 2500, "outflow", "expense"],
    ["BBPS Payment received", 100321, "inflow", "transfer"],
    ["Groceries", 100, "outflow", "expense"]
  ]);
});

it("ignores ICICI statement pages without the transaction table", () => {
  const result = extractIciciPdfPage(pageLines([
    item("Date", 30, 100),
    item("Transaction Details", 180, 100),
    item("Amount (in ₹)", 520, 100, 36)
  ]));
  expect(result).toEqual({ rows: [], foundTable: false, skipped: 0, issues: [] });
});

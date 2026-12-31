import { expect, it } from "vitest";
import * as XLSX from "xlsx";

import { investmentGroup, sources } from "./destinations";
import { parseWorkbookFile } from "./import";
import { portfolioAt } from "./portfolio";
import { parseEntry, parsePortfolioFile } from "./portfolio-import";

function parse(body: string, source = "indmoney") {
  return parsePortfolioFile(Buffer.from("Date,Symbol,Action,Units,Price,USD/INR,Trade ID\n" + body), source);
}

it("groups marked investments without guessing the broker for a remittance", () => {
  for (const name of ["ACH D- CTMOTILALM", "TP ACH NIPPON IND MF", "ICICI PRUDENTIAL MF", "SI HDFC MU", "PPFAS CAMS"]) {
    expect(investmentGroup(null, name)).toBe(sources.funds);
  }
  expect(investmentGroup(null, "RFX BTT USD314")).toContain("confirm broker");
  expect(investmentGroup("INDmoney", "RFX BTT USD314")).toBe(sources.indmoney);
  expect(investmentGroup(null, "UPI STAR INV")).toBe("Unassigned");
});

it("tracks fractional units by broker across months using only available dated quotes", () => {
  const trades = parse([
    "2026-11-02,csco,Buy,0.2,45,,a",
    "2026-11-03,CSCO,Buy,0.1,44,,b",
    "2026-11-10,CSCO,Quote,,50,80,",
    "2026-12-01,CSCO,Sell,0.2,53,,c",
    "2026-12-03,CSCO,Quote,,55,85,",
    "2026-12-04,CSCO,Sell,0.1,55,,d"
  ].join("\n"));
  const schwab = parse("11/02/2026,CSCO,Vest,1,,,x\n11/10/2026,CSCO,Quote,,50,80,", "schwab");
  const positions = [...trades.reverse(), ...schwab];
  expect(portfolioAt(positions, new Date("2026-11-04"))).toMatchObject({ paise: null, unpriced: 2 });
  expect(portfolioAt(positions, new Date("2026-11-30"))).toMatchObject({ paise: 520000, unpriced: 0 });
  expect(portfolioAt(positions, new Date("2026-12-03"))).toMatchObject({ paise: 446750 });
  expect(portfolioAt(positions, new Date("2026-12-04")).holdings).toHaveLength(1);
});

it("keeps missing FX and incomplete history out of the priced subtotal", () => {
  const rows = [
    ...parse("2026-11-01,A,Opening,2\n2026-11-02,A,Quote,,30"),
    ...parse("2026-11-01,B,Sell,2\n2026-11-02,B,Buy,3\n2026-11-02,B,Quote,,70", "zerodha"),
    ...parse("2026-11-01,Fund,SIP,2.5\n2026-11-02,Fund,Quote,,30.50", "funds")
  ];
  const result = portfolioAt(rows, new Date("2026-11-30"));
  expect(result).toMatchObject({ paise: 7625, unpriced: 2 });
  expect(result.holdings.map((item) => item.issue)).toEqual([null, "Needs USD/INR", "Missing earlier purchases"]);
});

it("reads a tradebook with a preamble and native spreadsheet dates", () => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
    ["Tradebook"], ["Trade Date", "Symbol", "Trade Type", "Quantity", "Price", "Trade ID"],
    [new Date(2026, 10, 3), "ABC", "buy", 5, 100, "one"]
  ]), "Trades");
  const [row] = parsePortfolioFile(XLSX.write(book, { type: "buffer", bookType: "xlsx" }), "zerodha");
  expect(row.date.toISOString()).toBe("2026-11-03T00:00:00.000Z");
  expect(row.fingerprint).toBe(parse("03/11/2026,abc,Buy,5,100,,one", "zerodha")[0].fingerprint);
});

it("rejects invalid trades, wrong currencies, and indistinguishable fills", () => {
  const line = "2026-11-10,ABC,Buy,1,30";
  expect(() => parse(line + "\n" + line)).toThrow("distinct Trade IDs");
  expect(parse(line + ",,1\n" + line + ",,2")).toHaveLength(2);
  expect(() => parse("31/11/2026,ABC,Buy,1,3")).toThrow("valid date");
  expect(() => parse("2026-11-10,ABC,Deposit,1,3")).toThrow("unrelated cash");
  expect(() => parse("2026-11-10,ABC,Sell,-1,3")).toThrow("positive");
  expect(() => parseEntry("funds", { date: "2026-10-01", instrument: "X", action: "buy", units: "1", currency: "USD" })).toThrow("INR");
});

it("detects an INDmoney USD trade report after its summary and stops at the disclaimer", async () => {
  const csv = [
    "Total Trades,2",
    "Total Buy Amount ($),30",
    "",
    "Trade Date,Ticker,Side,Quantity,($) Price,($) Amount,($) Commission,Status,Broker",
    "2026-11-10,ABC,Buy,1,30,30,0,FILLED,INDMONEY GLOBAL",
    "2026-11-11,ABC,Sell,0.5,32,16,0,FILLED,INDMONEY GLOBAL",
    "",
    "Disclaimer:-",
    "This report is for reference."
  ].join("\n");
  const buffer = Buffer.from(csv);
  const rows = parsePortfolioFile(buffer, "indmoney");
  expect(rows.map(row => [row.action, row.units?.toString(), row.price?.toString()])).toEqual([
    ["buy", "1", "30"], ["sell", "0.5", "32"]
  ]);
  expect(() => parsePortfolioFile(buffer, "zerodha")).toThrow("Choose INDmoney");
  expect(await parseWorkbookFile(new File([csv], "trades.csv"))).toEqual({
    headers: [], rows: [], portfolioReport: "indmoney"
  });
});

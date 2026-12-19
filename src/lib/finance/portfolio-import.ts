import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import * as XLSX from "xlsx";

import { isSource, isUsd } from "./destinations";
import { positionKey } from "./portfolio";

const indianDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" });
const columns = {
  date: ["date", "tradedate", "transactiondate", "executiondate", "allotmentdate"],
  instrument: ["symbol", "tradingsymbol", "ticker", "stocksymbol", "stock", "stockname", "instrument", "fund", "fundname", "scheme", "schemename", "security"],
  action: ["action", "tradetype", "transactiontype", "buysell", "side", "type", "activity", "ordertype"],
  units: ["units", "quantity", "qty", "shares", "numberofshares", "noofshares", "executedquantity"],
  price: ["price", "tradeprice", "executionprice", "priceusd", "priceinr", "nav", "pricepershare", "averageprice", "averagepriceusd", "pricepershareusd", "navinr"],
  usdInr: ["usdinr", "fx", "exchangerate"],
  reference: ["tradeid", "transactionid", "reference", "ref"],
  currency: ["currency", "tradecurrency"]
};
const actions = new Map([
  ["buy", "buy"], ["purchase", "buy"], ["sip", "buy"], ["reinvestshares", "buy"], ["vest", "buy"],
  ["sell", "sell"], ["redemption", "sell"], ["redeem", "sell"],
  ["opening", "opening"], ["quote", "quote"], ["price", "quote"]
]);
const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
function decimal(value: string, field: string) {
  if (!value) return null;
  const number = value.replace(/^[$₹]\s*/, "");
  if (!/^(?:\d{1,12}|\d{1,3}(?:,\d{3}){1,3})(?:\.\d{1,10})?$/.test(number) || !Number(number.replaceAll(",", ""))) {
    throw new Error(`Invalid ${field}. Use positive numbers.`);
  }
  return new Prisma.Decimal(number.replaceAll(",", ""));
}

export function parseEntry(source: string, row: Record<string, string>) {
  if (!isSource(source)) throw new Error("Choose a broker or mutual funds.");
  const action = actions.get(normalize(row.action));
  if (!action) throw new Error("Use buy, sell, opening or quote. Remove unrelated cash activity.");
  let day = row.date;
  const parts = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(day);
  if (parts) {
    const [, first, second, year] = parts;
    const [month, date] = source === "schwab" ? [first, second] : [second, first];
    day = [year, month.padStart(2, "0"), date.padStart(2, "0")].join("-");
  }
  const date = new Date(day);
  if (!/^[1-9]\d{3}-\d\d-\d\d$/.test(day) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day) {
    throw new Error("Use a valid date in YYYY-MM-DD format.");
  }
  if (day > indianDate.format(new Date())) {
    throw new Error("Activity cannot be dated in the future.");
  }
  const instrument = row.instrument.trim().replace(/\s+/g, " ");
  if (!instrument || instrument.length > 160) throw new Error("Provide a symbol or fund name.");
  if (source === "schwab" && instrument.toUpperCase() !== "CSCO") throw new Error("Use the CSCO symbol for Cisco shares.");
  const currency = isUsd(source) ? "USD" : "INR";
  if ((row.currency && row.currency.toUpperCase() !== currency) || row.price?.includes(isUsd(source) ? "₹" : "$")) {
    throw new Error(`This source expects ${currency}.`);
  }
  const units = decimal(row.units || "", "units");
  const price = decimal(row.price || "", "price");
  const usdInr = decimal(row.usdInr || "", "USD/INR");
  if (!isUsd(source) && usdInr) throw new Error("Leave USD/INR empty for INR holdings.");
  if (action === "quote" ? !price || units : !units) throw new Error("Trades need units. Quotes need a price and blank units.");
  const reference = row.reference || null;
  const key = positionKey(source, instrument);
  const identity = action === "quote" ? [key, day, action] : reference
    ? [key, day, reference] : [key, day, action, units, price];
  const fingerprint = createHash("sha256").update(JSON.stringify(identity)).digest("hex");
  return { source, instrument, action, date, units, price, usdInr, reference, fingerprint };
}

export function parsePortfolioFile(buffer: Buffer, source: string) {
  const workbook = XLSX.read(buffer, { type: "buffer", raw: true, cellDates: true, sheets: 0, sheetRows: 5020 });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) throw new Error("No worksheet found.");
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "" });
  const indexes = (row: unknown[]) => {
    const labels = row.map((value) => normalize(String(value)));
    return Object.fromEntries(Object.entries(columns).map(([field, aliases]) =>
      [field, aliases.map((name) => labels.indexOf(name)).find((i) => i >= 0) ?? -1]));
  };
  const start = rows.findIndex((row) => {
    const { date, instrument, action, units, price } = indexes(row);
    return date >= 0 && instrument >= 0 && action >= 0 && (units >= 0 || price >= 0);
  });
  if (start < 0) throw new Error("Expected Date, Symbol or Scheme, Action, and Units or Price on the first sheet.");
  if (sheet["!fullref"] || rows.length > 5000 + start + 1) throw new Error("Split the file into at most 5,000 rows.");
  const index = indexes(rows[start]);
  const seen = new Set<string>();
  const entries = rows.slice(start + 1).flatMap((row, i) => {
    if (row.every((cell) => !String(cell).trim())) return [];
    const fields = Object.fromEntries(Object.entries(index).map(([key, column]) => {
      const value = row[column];
      return [key, value instanceof Date ? XLSX.SSF.format("yyyy-mm-dd", value) : String(value ?? "").trim()];
    }));
    try {
      const entry = parseEntry(source, fields);
      if (seen.has(entry.fingerprint)) throw new Error("Repeated entry. Give identical fills distinct Trade IDs or remove duplicates.");
      seen.add(entry.fingerprint);
      return [entry];
    } catch (error) {
      throw new Error(`Row ${start + i + 2} · ${(error as Error).message}`);
    }
  });
  if (!entries.length) throw new Error("No activity found.");
  return entries;
}

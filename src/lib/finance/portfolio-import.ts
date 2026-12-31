import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import * as XLSX from "xlsx";

import { isSource, isUsd } from "./destinations";
import { portfolioMapping, type PortfolioLayout, type PortfolioLayoutDraft, type PortfolioMapping } from "./portfolio-layout";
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
export function isIndmoneyTradesHeader(row: unknown[]) {
  const labels = new Set(row.map(value => String(value).trim().toLowerCase().replace(/\s+/g, " ")));
  return ["trade date", "ticker", "side", "quantity", "($) price", "($) amount", "($) commission", "status", "broker"]
    .every(label => labels.has(label));
}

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

function suggestedMapping(row: unknown[]): PortfolioMapping {
  const labels = row.map(value => normalize(String(value)));
  return Object.fromEntries(Object.entries(columns).flatMap(([field, aliases]) => {
    const index = aliases.map(alias => labels.indexOf(alias)).find(index => index >= 0);
    return index === undefined ? [] : [[field, index]];
  }));
}

function completeMapping({ date, instrument, action, units, price }: PortfolioMapping) {
  return date !== undefined && instrument !== undefined && action !== undefined && (units !== undefined || price !== undefined);
}

function headerSignature(row: unknown[]) {
  const labels = row.map(value => String(value).trim().toLowerCase().replace(/\s+/g, " "));
  while (labels.at(-1) === "") labels.pop();
  return createHash("sha256").update(JSON.stringify(labels)).digest("hex");
}

type SavedLayout = { sheet: string; signature: string; mapping: PortfolioMapping; stopAt?: string };

export function preparePortfolioFile(buffer: Buffer, requested?: PortfolioLayout, savedLayouts: SavedLayout[] = []) {
  const options = { type: "buffer", raw: true, cellDates: true, sheetRows: 5020 } as const;
  const { SheetNames: sheets } = XLSX.read(buffer, { ...options, bookSheets: true });
  const readRows = (name: string) => {
    if (!sheets.includes(name)) throw new Error("Choose a worksheet from this file.");
    const sheet = XLSX.read(buffer, { ...options, sheets: name }).Sheets[name];
    const range = XLSX.utils.decode_range(sheet["!ref"] ?? "A1:A1");
    // A sheet whose first populated cell is below row 1 still uses worksheet row numbers.
    range.s.r = 0;
    range.s.c = 0;
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "", blankrows: true, range });
    return { rows, truncated: !!sheet["!fullref"] };
  };
  let sheet = requested?.sheet ?? sheets[0];
  if (!sheet) throw new Error("No worksheet found.");
  let data = readRows(sheet);
  let saved: SavedLayout | undefined;
  let detected = -1;
  if (!requested) {
    for (const name of sheets) {
      const candidates = savedLayouts.filter(layout => layout.sheet === name);
      if (!candidates.length) continue;
      const candidateData = name === sheet ? data : readRows(name);
      detected = candidateData.rows.findIndex(row => row.some(cell => String(cell).trim()) &&
        candidates.some(layout => layout.signature === headerSignature(row)));
      if (detected < 0) continue;
      saved = candidates.find(layout => layout.signature === headerSignature(candidateData.rows[detected]));
      data = candidateData;
      sheet = name;
      break;
    }
  }
  const { rows } = data;
  const start = requested?.headerRow !== undefined ? requested.headerRow - 1
    : detected >= 0 ? detected : rows.findIndex(row => completeMapping(suggestedMapping(row)));
  const header = rows[start] ?? [];
  const indmoneyReport = isIndmoneyTradesHeader(header);
  const mapping = requested?.mapping ?? saved?.mapping ?? suggestedMapping(header);
  const stopAt = requested?.stopAt ?? saved?.stopAt ?? (indmoneyReport ? "Disclaimer:-" : "");
  const draft: PortfolioLayoutDraft = {
    sheets, sheet, headerRow: start >= 0 ? start + 1 : undefined, lastRow: requested?.lastRow, stopAt,
    mapping, saved: !!saved, unmatched: !requested && !saved && savedLayouts.length > 0,
    columns: header.map((value, index) => ({ index, label: String(value).trim() || XLSX.utils.encode_col(index) }))
  };
  return { data, draft, signature: headerSignature(header), indmoneyReport };
}

export function parsePreparedPortfolio(
  prepared: ReturnType<typeof preparePortfolioFile>, source: string, remember = false
) {
  const { data: { rows, truncated }, draft, indmoneyReport } = prepared;
  if (indmoneyReport && source !== "indmoney") throw new Error("Choose INDmoney for this USD trades report.");
  const start = (draft.headerRow ?? 0) - 1;
  if (start < 0 || !rows[start]?.some(cell => String(cell).trim())) throw new Error("Choose the worksheet row with the column headings.");
  const mapping = portfolioMapping.parse(draft.mapping);
  if (!completeMapping(mapping) || Object.values(mapping).some(index => index >= draft.columns.length)) {
    throw new Error("Map Date, Symbol or fund, Action, and Units or Unit price to worksheet columns.");
  }
  const lastRow = remember ? undefined : draft.lastRow;
  if (lastRow !== undefined && (lastRow <= start + 1 || lastRow > rows.length)) {
    throw new Error("Last data row must be after the header and within the worksheet.");
  }
  const stopAt = draft.stopAt.toLowerCase();
  const footer = stopAt ? rows.findIndex((row, i) => i > start &&
    row.filter(cell => String(cell).trim()).length === 1 &&
    (String(row.find(cell => String(cell).trim())).trim().toLowerCase() === stopAt ||
      (indmoneyReport && stopAt === "disclaimer:-" && /^disclaimer\s*:\s*-?$/i.test(String(row[0]).trim())))) : -1;
  if (lastRow === undefined && stopAt && footer < 0 && !(indmoneyReport && stopAt === "disclaimer:-")) {
    throw new Error("Stop marker was not found. Check the text or choose the last data row.");
  }
  const end = lastRow ?? (footer < 0 ? rows.length : footer);
  if ((truncated && lastRow === undefined && footer < 0) || end - start - 1 > 5000) {
    throw new Error("Split the file into at most 5,000 data rows.");
  }
  const seen = new Set<string>();
  const entries = rows.slice(start + 1, end).flatMap((row, i) => {
    if (row.every(cell => !String(cell).trim())) return [];
    const fields = Object.fromEntries(Object.keys(columns).map(field => {
      const column = mapping[field as keyof PortfolioMapping];
      const value = column === undefined ? undefined : row[column];
      return [field, value instanceof Date ? XLSX.SSF.format("yyyy-mm-dd", value) : String(value ?? "").trim()];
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

export function parsePortfolioFile(buffer: Buffer, source: string) {
  return parsePreparedPortfolio(preparePortfolioFile(buffer), source);
}

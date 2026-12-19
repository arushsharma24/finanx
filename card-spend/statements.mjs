import { readFile, readdir } from "node:fs/promises";
import { extname, join } from "node:path";
import xlsx from "xlsx";
import { readHdfcPdf } from "./hdfc-pdf.mjs";

const parsers = new Map([
  ["table", { extensions: [".csv", ".xlsx", ".xls"], read: parseWorkbook }],
  ["hdfc-billed-excel", { extensions: [".xlsx", ".xls"], read: parseWorkbook }],
  ["hdfc-billed-pdf", { extensions: [".pdf"], read: parseHdfcPdfStatement }]
]);
const hdfcColumns = { date: 0, description: 1, amount: 2, direction: 3 };
const aliases = {
  date: ["transaction date", "txn date", "date", "posting date", "posted date", "transaction date time", "date and time", "date time"],
  description: ["description", "transaction description", "transaction details", "particulars", "narration", "merchant", "merchant name", "details"],
  amount: ["amount", "transaction amount", "amount inr", "amount in inr", "amount rs", "amount in rs", "txn amount", "billing amount"],
  debit: ["debit", "debit amount", "debit amt", "withdrawal", "withdrawal amount", "withdrawal amt", "dr"],
  credit: ["credit", "credit amount", "credit amt", "deposit", "deposit amount", "deposit amt", "cr"],
  direction: ["dr cr", "cr dr", "debit credit", "direction", "transaction type", "type"],
  currency: ["currency", "billing currency"]
};
const payments = /\b(?:payment (?:received|thank you|on cred)|(?:credit card|card|cc|bill) payment|thank you for (?:your )?payment|autopay|auto debit)\b/i;
const refunds = /\b(?:refund|chargeback|purchase reversal|merchant reversal)\b/i;
const monthNames = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function normalize(value) {
  return String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function findColumns(row, mapping) {
  const headers = row.map(normalize);
  return Object.fromEntries(Object.entries(aliases).map(([field, names]) => {
    const candidates = mapping[field] ? [normalize(mapping[field])] : names;
    return [field, candidates.map((name) => headers.indexOf(name)).find((index) => index >= 0) ?? -1];
  }));
}

function isoDate(year, month, day) {
  if (year >= 0 && year < 100) year += 2000;
  if (year < 1900 || year > 2199) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? date.toISOString().slice(0, 10) : null;
}

function parseDate(value, order, date1904) {
  if (typeof value === "number") {
    const date = xlsx.SSF.parse_date_code(value, { date1904 });
    return date ? isoDate(date.y, date.m, date.d) : null;
  }
  const input = String(value ?? "").trim();
  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:$|[ T])/.exec(input);
  if (iso) return isoDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const named = /^(\d{1,2})[-/ .]([a-z]{3,9})[-/ .,]+(\d{2}|\d{4})(?:$|\s)/i.exec(input);
  if (named) return isoDate(Number(named[3]), monthNames.indexOf(named[2].slice(0, 3).toLowerCase()) + 1, Number(named[1]));
  const numeric = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?:$|[ T])/.exec(input);
  if (!numeric) return null;
  const [, first, second, year] = numeric.map(Number);
  return order === "MDY" ? isoDate(year, first, second) : isoDate(year, second, first);
}

function parseAmount(value) {
  const input = String(value ?? "").trim();
  if (!input || input === "-" || input === "—") return { paise: 0, marker: "" };
  const marker = /(CR|DR)$/i.exec(input)?.[0].toUpperCase() ?? "";
  const numeric = input.replace(/(?:CR|DR)$/i, "").replace(/^(?:INR|Rs\.?|₹)\s*/i, "")
    .trim().replace(/^\((.+)\)$/, "-$1").replace(/[,\s]/g, "").replace("−", "-");
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(numeric)) return null;
  const paise = Math.round(Number(numeric) * 100);
  return Number.isSafeInteger(paise) ? { paise, marker } : null;
}

function amountAndDirection(row, columns, config) {
  const debit = parseAmount(row[columns.debit]);
  const credit = parseAmount(row[columns.credit]);
  if (!debit || !credit || (debit.paise && credit.paise)) return null;
  if (debit.paise || credit.paise) {
    return { amount: Math.abs(debit.paise || credit.paise), isCredit: Boolean(credit.paise) };
  }
  const entry = parseAmount(row[columns.amount]);
  if (!entry) return null;
  const direction = normalize(row[columns.direction]);
  const marker = entry.marker || direction;
  const isCredit = ["cr", "credit", "refund", "reversal", "payment", "inflow"].includes(marker)
    || (!["dr", "debit", "purchase", "charge", "outflow"].includes(marker)
      && (config.positiveMeans === "credit" ? entry.paise > 0 : entry.paise < 0));
  return { amount: Math.abs(entry.paise), isCredit };
}

function parseSheet(sheet, config, date1904) {
  const rows = xlsx.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: "", blankrows: false });
  if (config.parser === "hdfc-billed-excel") return parseHdfcBilledRows(rows, config);

  const mapping = config.columns ?? {};
  const header = rows.slice(0, 100).findIndex((row) => {
    const columns = findColumns(row, mapping);
    return columns.date >= 0 && columns.description >= 0
      && [columns.amount, columns.debit, columns.credit].some((index) => index >= 0)
      && Object.keys(mapping).every((field) => columns[field] >= 0);
  });
  if (header < 0) return null;
  return parseTransactionRows(rows.slice(header + 1), findColumns(rows[header], mapping), config, date1904);
}

function joinHdfcCells(row) {
  // The export can split a line into spreadsheet cells at unquoted commas.
  const last = row.findLastIndex((cell) => cell !== "");
  return row.slice(0, last + 1).join(",");
}

function parseHdfcBilledRows(rows, config) {
  const separator = "~|~";
  const header = rows.findIndex((row) => {
    const fields = String(row[0] ?? "").split(separator).map(normalize);
    return fields[0] === "transaction type" && fields[1] === "primary addon customer name"
      && fields[2] === "date" && fields[3] === "description" && fields[4] === "amt" && fields[5] === "debit credit";
  });
  if (header < 0) return null;

  const transactionRows = [];
  let skipped = 0;
  for (const row of rows.slice(header + 1)) {
    const line = joinHdfcCells(row).trim();
    if (!line) continue;
    if (/^reward points summary\b/i.test(line)) break;
    const [region, , date, description, amount, marker] = line.split(separator);
    const direction = normalize(marker);
    if (normalize(region) !== "domestic" || !amount?.trim() || marker === undefined || !["", "cr", "dr"].includes(direction)) {
      skipped += 1;
      continue;
    }
    transactionRows.push([date, description, amount, direction || "dr"]);
  }
  const parsed = parseTransactionRows(transactionRows, hdfcColumns, { ...config, dateOrder: "DMY" });
  return { transactions: parsed.transactions, skipped: parsed.skipped + skipped };
}

function parseTransactionRows(rows, columns, config, date1904) {
  const transactions = [];
  let skipped = 0;
  for (const row of rows) {
    const description = String(row[columns.description] ?? "").trim();
    const date = parseDate(row[columns.date], config.dateOrder, date1904);
    const currency = String(row[columns.currency] ?? "").trim().toUpperCase();
    const value = amountAndDirection(row, columns, config);
    if (!row[columns.date] && !description) continue;
    if (!date || !description || !value || (currency && !["INR", "₹"].includes(currency))) {
      skipped += 1;
      continue;
    }
    if (value.amount === 0) continue;
    const detail = description.toLowerCase();
    const type = normalize(row[columns.direction]);
    let kind = "charge";
    if (type === "payment" || payments.test(detail) || config.excludeContains?.some((term) => detail.includes(term))) {
      kind = "excluded";
    } else if (type === "refund" || refunds.test(detail) || (value.isCredit && /\bsurcharge waiver\b/i.test(detail))
      || config.refundContains?.some((term) => detail.includes(term))) {
      kind = "refund";
    } else if (value.isCredit) {
      kind = "unclassified";
    }
    transactions.push({ date, description: detail.replace(/\s+/g, " "), kind, amount: value.amount });
  }
  return { transactions, skipped };
}

function parseWorkbook(buffer, config, extension) {
  const workbook = xlsx.read(buffer, { type: "buffer", raw: true, cellFormula: false });
  const sheetNames = config.sheet && extension !== ".csv" ? [config.sheet] : workbook.SheetNames;
  for (const name of sheetNames) {
    if (!Object.hasOwn(workbook.Sheets, name)) continue;
    const parsed = parseSheet(workbook.Sheets[name], config, workbook.Workbook?.WBProps?.date1904);
    if (parsed) return parsed;
  }
  return null;
}

async function parseHdfcPdfStatement(buffer, config) {
  const extracted = await readHdfcPdf(buffer);
  if (!extracted) return null;
  const parsed = parseTransactionRows(extracted.rows, hdfcColumns, { ...config, dateOrder: "DMY" });
  return { transactions: parsed.transactions, skipped: parsed.skipped + extracted.skipped };
}

function validateConfig(config) {
  if (!config || typeof config !== "object" || Array.isArray(config)) throw new Error("Invalid metadata");
  if (!parsers.has(config.parser)) throw new Error("Invalid parser");
  for (const field of ["name", "sheet"]) {
    if (config[field] !== undefined && (typeof config[field] !== "string" || !config[field].trim())) {
      throw new Error("Invalid " + field);
    }
  }
  if (config.dateOrder !== undefined && !["DMY", "MDY"].includes(config.dateOrder)) throw new Error("Invalid dateOrder");
  if (config.positiveMeans !== undefined && !["charge", "credit"].includes(config.positiveMeans)) throw new Error("Invalid positiveMeans");
  if (config.columns !== undefined && (!config.columns || typeof config.columns !== "object"
    || Array.isArray(config.columns) || Object.entries(config.columns).some(([key, value]) =>
      !Object.hasOwn(aliases, key) || typeof value !== "string" || !normalize(value)))) throw new Error("Invalid columns");
  for (const field of ["excludeContains", "refundContains"]) {
    if (config[field] === undefined) continue;
    if (!Array.isArray(config[field]) || config[field].some((term) => typeof term !== "string" || !term.trim())) {
      throw new Error("Invalid " + field);
    }
    config[field] = config[field].map((term) => term.trim().toLowerCase());
  }
  return config;
}

function mergeStatement(transactions, previousCounts, months) {
  const counts = new Map();
  let duplicates = 0;
  for (const transaction of transactions) {
    const { date, description, kind, amount } = transaction;
    const key = JSON.stringify([date, description, kind, amount]);
    const count = (counts.get(key) ?? 0) + 1;
    counts.set(key, count);
    if (count <= (previousCounts.get(key) ?? 0)) {
      duplicates += 1;
      continue;
    }
    const month = date.slice(0, 7);
    const total = months[month] ??= { charges: 0, refunds: 0, unclassified: 0, excluded: 0, rows: 0 };
    total.rows += 1;
    if (kind === "charge") total.charges += amount;
    if (kind === "refund") total.refunds += amount;
    if (kind === "unclassified") total.unclassified += 1;
    if (kind === "excluded") total.excluded += 1;
  }
  for (const [key, count] of counts) previousCounts.set(key, Math.max(count, previousCounts.get(key) ?? 0));
  return duplicates;
}

async function readCard(root, id) {
  const directory = join(root, id);
  const card = { id, name: id, months: {}, files: [], alerts: [] };
  let config;
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
    if (!entries.some((entry) => entry.name === "card.json" && entry.isFile())) {
      card.alerts.push("Add a card.json with a parser before importing this card.");
      return card;
    }
    config = validateConfig(JSON.parse(await readFile(join(directory, "card.json"), "utf8")));
    card.name = config.name?.trim() ?? id;
  } catch {
    card.alerts.push("Could not read this card folder or card.json. Check the parser and settings in the README.");
    return card;
  }

  const parser = parsers.get(config.parser);
  const previousCounts = new Map();
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isFile() || entry.name.startsWith(".") || entry.name.startsWith("~$") || entry.name === "card.json") continue;
    const extension = extname(entry.name).toLowerCase();
    const file = { name: entry.name };
    card.files.push(file);
    if (!parser.extensions.includes(extension)) {
      file.error = "The " + config.parser + " parser accepts " + parser.extensions.join(", ") + ".";
      continue;
    }
    try {
      const parsed = await parser.read(await readFile(join(directory, entry.name)), config, extension);
      if (!parsed) {
        file.error = "No transaction table matched the " + config.parser + " parser.";
        continue;
      }
      file.rows = parsed.transactions.length;
      file.skipped = parsed.skipped;
      file.duplicates = mergeStatement(parsed.transactions, previousCounts, card.months);
    } catch (error) {
      file.error = error?.name === "PasswordException" ? "Use an unlocked copy of this PDF."
        : "Could not read this statement. Try a fresh unprotected export.";
    }
  }
  return card;
}

export async function readStatements(root) {
  const folders = (await readdir(root, { withFileTypes: true })).filter((entry) => entry.isDirectory() && !entry.name.startsWith("."));
  const cards = [];
  for (const folder of folders.sort((a, b) => a.name.localeCompare(b.name))) {
    cards.push(await readCard(root, folder.name));
  }
  return cards;
}

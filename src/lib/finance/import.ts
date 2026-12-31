import { AccountType, ConfidenceLevel, TransactionDirection, TransactionType, type CategorizationRule, type ScopedTypeRule } from "@prisma/client";
import { read, utils } from "xlsx";

import { applyCategorizationRules } from "./categorization";
import { findScopedTypeRule } from "./scoped-type-rules";
import type { Reconciliation } from "./reconciliation";
import { buildTransactionFingerprint } from "./duplicates";
import { isDividendDescription, normalizeCandidateTransaction, normalizeDescription } from "./normalize";
import { isIndmoneyTradesHeader } from "./portfolio-import";
import { importMappingFields, type ImportColumnMapping } from "./import-columns";

export type { ImportColumnMapping } from "./import-columns";

type RawImportData = {
  headers: string[];
  rows: string[][];
};

export type ImportPreviewRow = {
  dataRow?: number;
  baseType?: TransactionType;
  typeDecision?: string | null;
  date: string;
  amount: number;
  direction: TransactionDirection;
  rawDescription: string;
  merchantName: string | null;
  normalizedDescription: string;
  type: TransactionType;
  confidence: ConfidenceLevel;
  duplicate: boolean;
  categoryId: string | null;
  subcategory: string | null;
};

type ImportRowIssue = { row: number; reason: string };

export type ImportMetadata = {
  headers: string[];
  rows: string[][];
  detectedMapping?: ImportColumnMapping;
  appliedMapping?: ImportColumnMapping;
  previewRows?: ImportPreviewRow[];
  sourceSkipped?: number;
  portfolioReport?: "indmoney";
  pdfParsers?: import("./credit-card-pdf").CreditCardPdfParser[];
  sourceIssues?: { page: number; line: number; reason: string; text: string }[];
  reconciliation?: Reconciliation;
  confirmation?: {
    skippedDuplicateIndexes: number[];
    observations?: { index: number; transactionId: string; reason: string }[];
    refunds?: { index: number; purchaseId: string }[];
  };
  rowIssues?: ImportRowIssue[];
  error?: string;
};

export const workbookPasswordRequired = "File is password-protected";
export const workbookPasswordIncorrect = "The password is incorrect";

export async function parseWorkbookFile(file: File, password?: string): Promise<RawImportData & Pick<ImportMetadata, "portfolioReport">> {
  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  if (file.name.toLowerCase().endsWith(".csv")) {
    const hdfc = parseHdfcBilledCsv(buffer.toString("utf8"));
    if (hdfc) return hdfc;
  }
  const readWorkbook = (data: Buffer) => read(data, { cellDates: true, raw: true, type: "buffer" });
  let workbook;
  try {
    workbook = readWorkbook(buffer);
  } catch (error) {
    if (!password || !file.name.toLowerCase().endsWith(".xlsx")
      || !(error instanceof Error) || error.message !== workbookPasswordRequired) throw error;
    const { default: officeCrypto } = await import("officecrypto-tool");
    workbook = readWorkbook(await officeCrypto.decrypt(buffer, { password }));
  }

  let firstSheet: RawImportData | undefined;
  for (const name of workbook.SheetNames) {
    const matrix = utils.sheet_to_json<Array<string | number | Date>>(workbook.Sheets[name], {
      header: 1,
      blankrows: false,
      defval: "",
      raw: true
    }).map((row) => row.map((cell) => cell instanceof Date ? cell.toISOString().slice(0, 10) : String(cell)));

    if (matrix.some(isIndmoneyTradesHeader)) return { headers: [], rows: [], portfolioReport: "indmoney" };

    const headerIndex = matrix.findIndex((row) => {
      const mapping = detectColumnMapping(row.map(sanitizeHeader));
      return mapping.date && mapping.description && (mapping.amount || mapping.debit || mapping.credit);
    });
    const [headerRow = [], ...rows] = matrix.slice(Math.max(0, headerIndex));
    const headers = headerRow.map((value, index) => sanitizeHeader(value) || "Column " + (index + 1));
    const footerIndex = headers.some(isBillingAmountSign)
      ? rows.findIndex((row) => /^message details:?$/i.test(row[0]?.trim()) && row.slice(1).every((cell) => !cell.trim()))
      : -1;
    const transactionRows = footerIndex < 0 ? rows : rows.slice(0, footerIndex);
    const data = {
      headers,
      rows: headerIndex < 0 ? rows : transactionRows.filter((row) => {
        const nonempty = row.map((cell) => cell.trim()).filter(Boolean);
        const cardLabel = nonempty.length === 1 && /^\d{4,6}[X*]{4,}\d{4}$/i.test(nonempty[0].replace(/\s/g, ""));
        const repeatedHeader = row.every((cell, index) => sanitizeHeader(cell) === sanitizeHeader(headerRow[index] ?? ""));
        return !cardLabel && !repeatedHeader;
      })
    };
    if (headerIndex >= 0) return data;
    firstSheet ??= data;
  }
  return firstSheet ?? { headers: [], rows: [] };
}

function parseHdfcBilledCsv(text: string): RawImportData | null {
  const lines = text.split(/\r?\n/).map((line) => line.trim());
  const separator = "~|~";
  const headerIndex = lines.findIndex((line) => {
    const headers = line.split(separator).map((field) => field.trim().toLowerCase());
    return headers.slice(0, 5).join(separator) ===
      ["transaction type", "primary / addon customer name", "date", "description", "amt"].join(separator)
      && /^debit\s*\/\s*credit$/.test(headers[5] ?? "");
  });
  if (headerIndex < 0) return null;

  const rows: string[][] = [];
  for (const line of lines.slice(headerIndex + 1)) {
    if (/^(?:rewards?(?: program)? points summary|state account branch gstn)\b/i.test(line)) break;
    if (!line) continue;
    const [, , date = "", description = "", amount = "", direction] = line.split(separator);
    rows.push([date, description, amount, direction === undefined ? "Missing" : direction.trim() || "DR"]);
  }
  return { headers: ["Date", "Description", "Amount", "Direction"], rows };
}

function sanitizeHeader(value: string) {
  return String(value)
    .replace(/[^\w\s/-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isBillingAmountSign(header?: string) {
  return /^billing\s*amount\s*sign$/i.test(header ?? "");
}

export function detectColumnMapping(headers: string[]): ImportColumnMapping {
  const normalized = headers.map((header) => header.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim());
  const find = (patterns: RegExp) => headers[normalized.findIndex((header) => patterns.test(header))];

  return {
    date: find(/^(?:transaction date|txn date|tran date|date)(?: time)?$/) ?? find(/^(?:posted|posting|value) date$/),
    description: find(/^(?:transaction )?(?:description|details|narration|particulars|remarks|merchant(?: name)?)$/),
    debit: find(/^(?:debit|withdrawal|withdrawals|dr)(?: amt| amount)?(?: inr| rs)?$/),
    credit: find(/^(?:credit|deposit|deposits|cr)(?: amt| amount)?(?: inr| rs)?$/),
    amount: find(/^(?:(?:transaction|txn|billing) )?(?:amount|amt)(?: (?:in )?(?:inr|rs))?$/),
    direction: find(/^(?:direction|cr dr|dr cr|debit credit|credit debit|(?:billing )?amount sign)$/) ?? find(/^(?:transaction )?type$/),
    investmentActivity: find(/^(?:investment )?activity$/)
  };
}

function getCell(row: string[], headers: string[], header?: string) {
  if (!header) {
    return "";
  }

  const index = headers.indexOf(header);
  return index >= 0 ? String(row[index] ?? "").trim() : "";
}

function parseDateValue(value: string, order: ImportColumnMapping["dateOrder"]) {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(value);
  const numeric = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(value);
  const named = /^(\d{1,2})[- /]([a-z]{3,9})[- /](\d{2}|\d{4})$/i.exec(value);
  if (!iso && !numeric && !named) return null;

  const parts = (iso ?? numeric ?? named)!;
  const monthNames = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const [year, month, day] = iso
    ? [Number(parts[1]), Number(parts[2]), Number(parts[3])]
    : [Number(parts[3]), named ? monthNames.indexOf(parts[2].slice(0, 3).toLowerCase()) + 1
      : Number(parts[order === "MDY" ? 1 : 2]), Number(parts[order === "MDY" && !named ? 2 : 1])];
  const fullYear = year < 100 ? year + 2000 : year;
  const hour = Number(parts[4] ?? 0);
  const minute = Number(parts[5] ?? 0);
  const second = Number(parts[6] ?? 0);
  const date = new Date(Date.UTC(fullYear, month - 1, day, hour, minute, second));
  return date.getUTCFullYear() === fullYear && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day && hour < 24 && minute < 60 && second < 60 ? date : null;
}

function parseAmountValue(value: string) {
  if (!value || value === "-" || value === "—") return 0;
  const normalized = value.replace(/(?:cr|dr)$/i, "").trim().replace(/^(?:inr|rs\.?|₹)\s*/i, "")
    .replace(/^\((.*)\)$/, "-$1").replace(/[,\s]/g, "").replace("−", "-");
  if (!/^[+-]?\d+(?:\.\d{1,2})?$/.test(normalized)) return NaN;
  const amount = Number(normalized);
  return Number.isSafeInteger(Math.round(amount * 100)) ? amount : NaN;
}

type ExistingImportTransaction = {
  date: Date;
  amount: number | { toString(): string };
  accountId: string;
  normalizedDescription: string;
  direction?: TransactionDirection;
};

export function markImportDuplicates(rows: ImportPreviewRow[], accountId: string, existing: ExistingImportTransaction[]) {
  const fingerprint = (transaction: Parameters<typeof buildTransactionFingerprint>[0] & { direction?: TransactionDirection }) =>
    buildTransactionFingerprint(transaction) + "|" + (transaction.direction ?? "");
  const fingerprints = new Map<string, number>();
  for (const transaction of existing) {
    const key = fingerprint({ ...transaction, amount: Number(transaction.amount) });
    fingerprints.set(key, (fingerprints.get(key) ?? 0) + 1);
  }

  return rows.map((row) => {
    const key = fingerprint({ ...row, date: new Date(row.date), accountId });
    const remaining = fingerprints.get(key) ?? 0;
    if (remaining > 0) fingerprints.set(key, remaining - 1);
    return { ...row, duplicate: remaining > 0 };
  });
}

type ImportPreviewParams = {
  rawData: RawImportData;
  mapping: ImportColumnMapping;
  accountId: string;
  accountType?: AccountType;
  rules: CategorizationRule[];
  scopedRules?: ScopedTypeRule[];
  dividendCategoryId?: string;
  existingTransactions: ExistingImportTransaction[];
};

export function buildImportPreview(params: ImportPreviewParams) {
  return inspectImportRows(params).previewRows;
}

const investmentActivities = new Map<string, { type: TransactionType; direction: TransactionDirection }>([
  ...["sip", "lump sum", "purchase", "buy"].map((name) => [name, {
    type: TransactionType.unknown, direction: TransactionDirection.outflow
  }] as const),
  ...["redemption", "sell"].map((name) => [name, {
    type: TransactionType.unknown, direction: TransactionDirection.inflow
  }] as const),
  ["deposit", { type: TransactionType.transfer, direction: TransactionDirection.inflow }],
  ["withdrawal", { type: TransactionType.transfer, direction: TransactionDirection.outflow }]
]);

export function inspectImportRows(params: ImportPreviewParams) {
  const rowIssues: ImportRowIssue[] = [];
  const previewRows = params.rawData.rows
    .map((row, index): ImportPreviewRow | null => {
      const skip = (reason: string) => {
        rowIssues.push({ row: index + 1, reason });
        return null;
      };
      const dateValue = getCell(row, params.rawData.headers, params.mapping.date);
      const descriptionValue = getCell(row, params.rawData.headers, params.mapping.description);
      const debitValue = getCell(row, params.rawData.headers, params.mapping.debit);
      const creditValue = getCell(row, params.rawData.headers, params.mapping.credit);
      const amountValue = getCell(row, params.rawData.headers, params.mapping.amount);
      const directionValue = getCell(row, params.rawData.headers, params.mapping.direction).toLowerCase();

      const date = parseDateValue(dateValue, params.mapping.dateOrder);
      if (!params.mapping.date) return skip("No date column mapped.");
      if (!date) return skip(dateValue ? `Invalid date “${dateValue}”.` : "Date is empty.");
      if (!params.mapping.description) return skip("No description column mapped.");
      if (!descriptionValue) return skip("Description is empty.");

      const investmentAccount = params.accountType === AccountType.investment;
      const activityValue = getCell(row, params.rawData.headers, params.mapping.investmentActivity);
      const activity = investmentAccount ? investmentActivities.get(normalizeDescription(activityValue)) : undefined;
      if (investmentAccount && !activity) {
        if (!params.mapping.investmentActivity) return skip("Map an investment activity column.");
        return skip(activityValue ? `Unrecognized investment activity “${activityValue}”.` : "Investment activity is empty.");
      }

      let amount = 0;
      let direction: TransactionDirection = TransactionDirection.outflow;

      if (debitValue || creditValue) {
        const debit = Math.abs(parseAmountValue(debitValue));
        const credit = Math.abs(parseAmountValue(creditValue));
        if (!Number.isFinite(debit) || !Number.isFinite(credit)) return skip("Debit or credit amount is invalid.");
        if (debit > 0 && credit > 0) return skip("Both debit and credit have amounts.");
        amount = debit || credit;
        direction = credit > 0 ? TransactionDirection.inflow : TransactionDirection.outflow;
      } else {
        if (!params.mapping.amount && !params.mapping.debit && !params.mapping.credit) return skip("No amount, debit, or credit column mapped.");
        if (!amountValue) return skip("Amount is empty.");
        const signedAmount = parseAmountValue(amountValue);
        if (!Number.isFinite(signedAmount)) return skip(`Invalid amount “${amountValue}”.`);
        amount = Math.abs(signedAmount);
        // ICICI annual exports repeat the signed billed amount in this column instead of CR or DR.
        const repeatedSignedAmount = isBillingAmountSign(params.mapping.direction) && directionValue
          && parseAmountValue(directionValue) === signedAmount;
        const marker = /(?:cr|dr)$/i.exec(amountValue)?.[0].toLowerCase()
          ?? (repeatedSignedAmount ? (signedAmount < 0 ? "cr" : "dr") : directionValue);
        if (activity) {
          direction = activity.direction;
        } else if (["cr", "c", "credit", "in", "inflow", "deposit"].includes(marker)) {
          direction = TransactionDirection.inflow;
        } else if (!["dr", "d", "debit", "out", "outflow", "withdrawal"].includes(marker)) {
          if (marker) return skip(`Unrecognized debit or credit marker “${marker}”.`);
          const isCredit = params.mapping.positiveIsCredit ? signedAmount > 0 : signedAmount < 0;
          direction = isCredit ? TransactionDirection.inflow : TransactionDirection.outflow;
        }
      }

      if (amount <= 0) return skip("Amount is zero.");

      const normalized = normalizeCandidateTransaction({
        date,
        amount,
        direction: activity?.direction ?? direction,
        rawDescription: descriptionValue,
        accountType: params.accountType
      });

      if (activity) {
        normalized.type = activity.type;
        normalized.confidence = activity.type === TransactionType.unknown ? ConfidenceLevel.low : ConfidenceLevel.medium;
      }

      const suggested = applyCategorizationRules(
        {
          ...normalized,
          accountId: params.accountId
        },
        params.rules
      );

      const typeRule = findScopedTypeRule({ ...normalized, accountId: params.accountId }, params.scopedRules ?? []);
      const type = typeRule?.type ?? normalized.type;
      const dividendCategoryId = type === TransactionType.income && normalized.direction === TransactionDirection.inflow
        && isDividendDescription(normalized.normalizedDescription) ? params.dividendCategoryId : undefined;
      return {
        baseType: normalized.type,
        typeDecision: typeRule ? `rule:${typeRule.id}` : null,
        dataRow: index + 1,
        date: normalized.date.toISOString(),
        amount: normalized.amount,
        direction: normalized.direction,
        rawDescription: normalized.rawDescription,
        merchantName: normalized.merchantName ?? null,
        normalizedDescription: normalized.normalizedDescription,
        type,
        confidence: suggested ? ConfidenceLevel.high : normalized.confidence,
        duplicate: false,
        categoryId: suggested?.categoryId ?? dividendCategoryId ?? null,
        subcategory: suggested?.subcategory ?? null
      } satisfies ImportPreviewRow;
    })
    .filter((row): row is ImportPreviewRow => row !== null);

  return {
    previewRows: markImportDuplicates(previewRows, params.accountId, params.existingTransactions),
    rowIssues
  };
}

export function readImportMapping(formData: FormData, headers: string[]): ImportColumnMapping {
  const mapping: ImportColumnMapping = {
    dateOrder: formData.get("dateOrder") === "MDY" ? "MDY" : "DMY",
    positiveIsCredit: formData.get("positiveIsCredit") === "on"
  };
  for (const field of importMappingFields) {
    const value = formData.get(field);
    if (typeof value === "string" && headers.includes(value)) mapping[field] = value;
  }
  return mapping;
}

export function summarizeImportRows(rows: ImportPreviewRow[]) {
  let debitPaise = 0;
  let creditPaise = 0;
  for (const row of rows) {
    const paise = Math.round(row.amount * 100);
    if (row.direction === "inflow") creditPaise += paise;
    else debitPaise += paise;
  }
  return { debits: debitPaise / 100, credits: creditPaise / 100, netDebit: (debitPaise - creditPaise) / 100 };
}

export function summarizeImportMonths(rows: ImportPreviewRow[], isDuplicate?: (row: ImportPreviewRow, index: number) => boolean) {
  const months = new Map<string, { rows: ImportPreviewRow[]; duplicates: number }>();
  rows.forEach((row, index) => {
    const month = row.date.slice(0, 7);
    const group = months.get(month) ?? { rows: [], duplicates: 0 };
    group.rows.push(row);
    if (isDuplicate?.(row, index)) group.duplicates += 1;
    months.set(month, group);
  });

  return [...months].sort(([left], [right]) => left.localeCompare(right)).map(([month, group]) => ({
    month,
    count: group.rows.length,
    duplicates: isDuplicate ? group.duplicates : null,
    additions: isDuplicate ? group.rows.length - group.duplicates : null,
    ...summarizeImportRows(group.rows)
  }));
}

export function parseImportMetadata(value: string | null): ImportMetadata | null {
  if (!value) {
    return null;
  }

  try {
    return JSON.parse(value) as ImportMetadata;
  } catch {
    return null;
  }
}

export function serializeImportMetadata(metadata: ImportMetadata) {
  return JSON.stringify(metadata);
}

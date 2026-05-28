import { ConfidenceLevel, TransactionDirection, TransactionType, type CategorizationRule } from "@prisma/client";
import { read, utils } from "xlsx";

import { applyCategorizationRules, detectDuplicate, normalizeCandidateTransaction } from "@/lib/finance";

type RawImportData = {
  headers: string[];
  rows: string[][];
};

export type ImportColumnMapping = {
  date?: string;
  description?: string;
  debit?: string;
  credit?: string;
  amount?: string;
  direction?: string;
};

export type ImportPreviewRow = {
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

export type ImportMetadata = {
  headers: string[];
  rows: string[][];
  detectedMapping?: ImportColumnMapping;
  appliedMapping?: ImportColumnMapping;
  previewRows?: ImportPreviewRow[];
};

export async function parseWorkbookFile(file: File) {
  const arrayBuffer = await file.arrayBuffer();
  const workbook = read(Buffer.from(arrayBuffer), {
    cellDates: true,
    type: "buffer"
  });
  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  const matrix = utils.sheet_to_json<string[]>(sheet, {
    header: 1,
    defval: "",
    raw: false
  });

  const [headerRow = [], ...bodyRows] = matrix;
  const headers = headerRow.map((value, index) => sanitizeHeader(value || `column_${index + 1}`));
  const rows = bodyRows.filter((row) => row.some((cell) => String(cell ?? "").trim().length > 0));

  return {
    headers,
    rows
  } satisfies RawImportData;
}

function sanitizeHeader(value: string) {
  return String(value)
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[^\w\s/-]/g, "");
}

export function detectColumnMapping(headers: string[]): ImportColumnMapping {
  const lowerHeaders = headers.map((header) => header.toLowerCase());
  const find = (patterns: string[]) => headers[lowerHeaders.findIndex((header) => patterns.some((pattern) => header.includes(pattern)))];

  return {
    date: find(["date", "txn date", "posted date"]),
    description: find(["description", "details", "narration", "merchant"]),
    debit: find(["debit", "withdrawal", "dr"]),
    credit: find(["credit", "deposit", "cr"]),
    amount: find(["amount", "transaction amount"]),
    direction: find(["direction", "type"])
  };
}

function getCell(row: string[], headers: string[], header?: string) {
  if (!header) {
    return "";
  }

  const index = headers.indexOf(header);
  return index >= 0 ? String(row[index] ?? "").trim() : "";
}

function parseDateValue(value: string) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function parseAmountValue(value: string) {
  const normalized = value.replace(/[^0-9.-]/g, "");
  const numeric = Number(normalized);
  return Number.isFinite(numeric) ? Math.abs(numeric) : 0;
}

export function buildImportPreview(params: {
  rawData: RawImportData;
  mapping: ImportColumnMapping;
  accountId: string;
  rules: CategorizationRule[];
  existingTransactions: Array<{
    date: Date;
    amount: number | { toString(): string };
    accountId: string;
    normalizedDescription: string;
  }>;
}) {
  const fingerprints = new Set(
    params.existingTransactions.map((transaction) => {
      return `${transaction.accountId}|${new Date(transaction.date).toISOString().slice(0, 10)}|${Number(transaction.amount).toFixed(2)}|${transaction.normalizedDescription}`;
    })
  );

  const previewRows = params.rawData.rows
    .map((row) => {
      const dateValue = getCell(row, params.rawData.headers, params.mapping.date);
      const descriptionValue = getCell(row, params.rawData.headers, params.mapping.description);
      const debitValue = getCell(row, params.rawData.headers, params.mapping.debit);
      const creditValue = getCell(row, params.rawData.headers, params.mapping.credit);
      const amountValue = getCell(row, params.rawData.headers, params.mapping.amount);
      const directionValue = getCell(row, params.rawData.headers, params.mapping.direction).toLowerCase();

      const date = parseDateValue(dateValue);
      if (!date || !descriptionValue) {
        return null;
      }

      let amount = 0;
      let direction: TransactionDirection = TransactionDirection.outflow;

      if (debitValue || creditValue) {
        const debit = parseAmountValue(debitValue);
        const credit = parseAmountValue(creditValue);
        amount = debit || credit;
        direction = credit > 0 ? TransactionDirection.inflow : TransactionDirection.outflow;
      } else {
        amount = parseAmountValue(amountValue);
        direction = directionValue.startsWith("in") || directionValue.includes("credit")
          ? TransactionDirection.inflow
          : TransactionDirection.outflow;
      }

      if (amount <= 0) {
        return null;
      }

      const normalized = normalizeCandidateTransaction({
        date,
        amount,
        direction,
        rawDescription: descriptionValue
      });

      const suggested = applyCategorizationRules(
        {
          ...normalized,
          accountId: params.accountId
        },
        params.rules
      );

      const duplicate = detectDuplicate(
        {
          accountId: params.accountId,
          date: normalized.date,
          amount: normalized.amount,
          normalizedDescription: normalized.normalizedDescription
        },
        fingerprints
      );

      return {
        date: normalized.date.toISOString(),
        amount: normalized.amount,
        direction: normalized.direction,
        rawDescription: normalized.rawDescription,
        merchantName: normalized.merchantName ?? null,
        normalizedDescription: normalized.normalizedDescription,
        type: normalized.type,
        confidence: suggested ? ConfidenceLevel.high : normalized.confidence,
        duplicate,
        categoryId: suggested?.categoryId ?? null,
        subcategory: suggested?.subcategory ?? null
      } satisfies ImportPreviewRow;
    })
    .filter((row): row is ImportPreviewRow => row !== null);

  return previewRows;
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

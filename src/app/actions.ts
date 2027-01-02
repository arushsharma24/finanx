"use server";

import {
  AccountType,
  ConfidenceLevel,
  Prisma,
  ImportStatus,
  MatchType,
  TransactionDirection,
  TransactionType
} from "@prisma/client";
import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  inspectImportRows,
  detectColumnMapping,
  parseImportMetadata,
  parseWorkbookFile,
  readImportMapping,
  serializeImportMetadata,
  workbookPasswordRequired,
  workbookPasswordIncorrect,
  type ImportMetadata,
  type ImportColumnMapping
} from "@/lib/finance/import";
import { applyCategorizationRules, createMonthPeriod, normalizeCandidateTransaction } from "@/lib/finance";
import { headlineMetrics, validTypeForDirection } from "@/lib/finance/contributions";
import { categoryTypeForTransaction, categoryTypeWhere, isCategoryType } from "@/lib/finance/category-paths";
import { dividendGroup } from "@/lib/finance/month-comparison";
import { categorizationQueueWhere } from "@/lib/finance/categorization-queue";
import { reviewImportRows, type ImportDecisions, type ImportWriteRow } from "@/lib/finance/import-review";
import { reconcileStatement, statementRange } from "@/lib/finance/reconciliation";
import { findScopedTypeRule } from "@/lib/finance/scoped-type-rules";
import { resolveImportMonth } from "@/lib/finance/import-coverage";
import { prisma } from "@/lib/prisma";
import { accountsWithSavedImportLayout, getAccountImportMapping } from "@/lib/finance/account-import-mapping";
import { matchPdfIssuer, maskedStatementEndings, maxStatementBytes, statementFileType, suggestStatementAccount } from "@/lib/finance/statement-account-match";

function formString(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function formNumber(formData: FormData, key: string) {
  const value = formString(formData, key);
  return value ? Number(value) : 0;
}

function formBoolean(formData: FormData, key: string) {
  return formData.get(key) === "on";
}

async function activeCategoryId(formData: FormData, key = "categoryId", existing?: string | null, type?: TransactionType) {
  const id = formString(formData, key);
  if (id && id !== existing && !await prisma.category.findFirst({
    where: { id, active: true, ...(type && categoryTypeWhere(type)) }, select: { id: true }
  })) {
    throw new Error(type ? "Choose an active category for this transaction type."
      : "This category is no longer available. Refresh and choose an active category.");
  }
  return id;
}

function importWorkspacePath(importId: string, formData: FormData) {
  const params = new URLSearchParams({ importId, month: resolveImportMonth(formString(formData, "coverageMonth")).selected });
  const batchId = formString(formData, "batchId");
  if (batchId) params.set("batch", batchId);
  return ("/import?" + params.toString() + "#import-workspace") as Route;
}

function revalidateCorePages() {
  ["/dashboard", "/review", "/transactions", "/import", "/categorize", "/rules", "/accounts", "/categories", "/reports/monthly"].forEach(
    (path) => revalidatePath(path)
  );
}

export async function createTransactionAction(formData: FormData) {
  const accountId = formString(formData, "accountId");
  const amount = formNumber(formData, "amount");
  const date = new Date(formString(formData, "date"));
  const rawDescription = formString(formData, "rawDescription");
  const month = formString(formData, "month");

  const normalized = normalizeCandidateTransaction({
    date,
    amount,
    direction: formString(formData, "direction") as TransactionDirection,
    rawDescription
  });

  const selectedType = formString(formData, "type");
  if (selectedType && !validTypeForDirection(selectedType, normalized.direction)) {
    throw new Error("The transaction type conflicts with its direction.");
  }
  const type = (selectedType || normalized.type) as TransactionType;

  await prisma.transaction.create({
    data: {
      date,
      amount,
      direction: normalized.direction,
      accountId,
      merchantName: normalized.merchantName,
      rawDescription,
      normalizedDescription: normalized.normalizedDescription,
      type,
      typeDecision: selectedType ? "manual" : null,
      categoryId: await activeCategoryId(formData, "categoryId", undefined, type) || null,
      confidence: ConfidenceLevel.manual,
      isShared: formBoolean(formData, "isShared"),
      personalShareAmount: formBoolean(formData, "isShared") ? (formString(formData, "personalShareAmount") ? formNumber(formData, "personalShareAmount") : null) : null,
      excludeFromSpending: formBoolean(formData, "excludeFromSpending"),
      excludeReason: formString(formData, "excludeReason") || null,
      notes: formString(formData, "notes") || null
    }
  });

  revalidateCorePages();
  redirect(`/transactions?month=${month || ""}`);
}

export async function updateTransactionAction(formData: FormData) {
  const id = formString(formData, "id");
  const returnQuery = new URLSearchParams(formString(formData, "returnQuery"));
  returnQuery.delete("edit");
  const direction = formString(formData, "direction") as TransactionDirection;
  const dateValue = formString(formData, "date");
  const stored = await prisma.transaction.findUnique({
    where: { id },
    select: { date: true, sourceFileId: true, rawDescription: true, direction: true, type: true, categoryId: true, amount: true, accountId: true, bankRepayment: true, cardRepayment: true }
  });
  if (!stored) redirect("/transactions");
  const date = stored.date.toISOString().slice(0, 10) === dateValue ? stored.date : new Date(dateValue);
  const amount = formNumber(formData, "amount");

  const rawDescription = stored.sourceFileId ? stored.rawDescription : formString(formData, "rawDescription") || stored.rawDescription;
  const normalized = rawDescription === stored.rawDescription ? undefined : normalizeCandidateTransaction({ date, amount, direction, rawDescription });
  const type = formString(formData, "type") as TransactionType;
  if ((type !== stored.type || direction !== stored.direction) && !validTypeForDirection(type, direction)) {
    throw new Error("The transaction type conflicts with its direction.");
  }
  if ((stored.bankRepayment || stored.cardRepayment) && (type !== stored.type || direction !== stored.direction ||
    amount !== Number(stored.amount) || date.getTime() !== stored.date.getTime() || formString(formData, "accountId") !== stored.accountId)) {
    redirect(`/review?month=${stored.date.toISOString().slice(0, 7)}&transaction=${id}`);
  }
  const categoryId = await activeCategoryId(formData, "categoryId", type === stored.type ? stored.categoryId : undefined, type) || null;
  const selectedExpense = formString(formData, "settledExpenseId");
  const settledExpense = type === TransactionType.split_settlement && selectedExpense && selectedExpense !== id
    ? await prisma.transaction.findFirst({ where: { id: selectedExpense, type: TransactionType.expense }, select: { id: true } })
    : null;

  await prisma.transaction.update({
    where: { id },
    data: {
      date,
      amount,
      direction,
      accountId: formString(formData, "accountId"),
      displayName: formData.has("displayName") ? formString(formData, "displayName") || null : undefined,
      rawDescription: normalized?.rawDescription,
      normalizedDescription: normalized?.normalizedDescription,
      merchantName: normalized?.merchantName,
      type,
      typeDecision: type !== stored.type || direction !== stored.direction ? "manual" : undefined,
      investmentDestination: type !== "investment" ? null
        : formData.has("destination") ? formString(formData, "destination").slice(0, 120) || null : undefined,
      settledExpenseId: settledExpense?.id ?? null,
      categoryId,
      subcategory: categoryId !== stored.categoryId ? null : undefined,
      isShared: formBoolean(formData, "isShared"),
      personalShareAmount: formBoolean(formData, "isShared") ? (formString(formData, "personalShareAmount") ? formNumber(formData, "personalShareAmount") : null) : null,
      excludeFromSpending: formBoolean(formData, "excludeFromSpending"),
      excludeReason: formString(formData, "excludeReason") || null,
      notes: formString(formData, "notes") || null,
      confidence: categoryId !== stored.categoryId ? ConfidenceLevel.manual : undefined
    }
  });

  revalidateCorePages();
  if (formString(formData, "returnTo") === "queue") redirect(queuePath(id));
  redirect(("/transactions?" + returnQuery.toString()) as Route);
}

export async function bulkUpdateTransactionsAction(formData: FormData) {
  const ids = formString(formData, "ids")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);

  if (!ids.length) {
    redirect("/transactions");
  }

  const action = formString(formData, "bulkAction");
  const returnQuery = new URLSearchParams(formString(formData, "returnQuery"));
  returnQuery.delete("edit");

  const data: Record<string, unknown> = {};

  if (action === "setCategory") {
    const categoryId = formString(formData, "bulkCategoryId") || null;
    await prisma.$transaction(async (db) => {
      if (categoryId) {
        const rows = await db.transaction.findMany({ where: { id: { in: ids } }, select: { type: true }, distinct: ["type"] });
        const types = new Set(rows.map(({ type }) => categoryTypeForTransaction(type)));
        const [type] = types;
        if (types.size !== 1 || !await db.category.findFirst({
          where: { id: categoryId, active: true, ...categoryTypeWhere(type) }, select: { id: true }
        })) {
          throw new Error("Choose an active category that fits all selected transactions.");
        }
      }
      await db.transaction.updateMany({
        where: { id: { in: ids } },
        data: { categoryId, subcategory: null, confidence: ConfidenceLevel.manual }
      });
    });
  }

  if (action === "setType") {
    const type = formString(formData, "bulkType");
    await prisma.$transaction(async (db) => {
      const rows = await db.transaction.findMany({ where: { id: { in: ids } }, select: { direction: true, type: true } });
      if (rows.some((row) => row.type !== type && !validTypeForDirection(type, row.direction))) {
        throw new Error("The selected type conflicts with the direction of one or more transactions.");
      }
      await db.transaction.updateMany({
        where: { id: { in: ids }, type: { not: type as TransactionType }, bankRepayment: null, cardRepayment: null },
        data: {
          type: type as TransactionType,
          typeDecision: "manual",
          investmentDestination: type !== "investment" ? null : undefined,
          settledExpenseId: type !== "split_settlement" ? null : undefined
        }
      });
    });
  }

  if (action === "markShared") {
    data.isShared = true;
  }

  if (action === "exclude") {
    data.excludeFromSpending = true;
    data.excludeReason = "Bulk excluded";
  }

  if (Object.keys(data).length) await prisma.transaction.updateMany({
    where: { id: { in: ids } },
    data
  });

  revalidateCorePages();
  redirect((`/transactions?${returnQuery}`) as Route);
}

export async function createSharedAdjustmentAction(formData: FormData) {
  const month = formString(formData, "month");
  const { startDate: start, endDate: end } = createMonthPeriod(month);

  await prisma.sharedAdjustment.create({
    data: {
      monthStart: start,
      monthEnd: end,
      categoryId: await activeCategoryId(formData, "categoryId", undefined, TransactionType.expense) || null,
      description: formString(formData, "description"),
      amount: formNumber(formData, "amount"),
      adjustmentType: formString(formData, "adjustmentType") as "reduce_expense" | "increase_expense",
      notes: formString(formData, "notes") || null
    }
  });

  revalidateCorePages();
  redirect(`/transactions?month=${month}`);
}

function readAccountMetadata(formData: FormData) {
  const name = formString(formData, "name");
  const type = formString(formData, "type") as AccountType;
  const last4 = formString(formData, "last4");
  if (!name || !Object.values(AccountType).includes(type) || (last4 && !/^\d{4}$/.test(last4))) {
    redirect("/accounts?error=metadata");
  }
  const trackedFromMonth = formString(formData, "trackedFromMonth") || null;
  const trackedThroughMonth = formString(formData, "trackedThroughMonth") || null;
  const validMonth = /^[1-9]\d{3}-(?:0[1-9]|1[0-2])$/;
  if ([trackedFromMonth, trackedThroughMonth].some((month) => month && !validMonth.test(month))
    || (trackedFromMonth && trackedThroughMonth && trackedFromMonth > trackedThroughMonth)) {
    redirect("/accounts?error=tracking");
  }
  const roles = formData.getAll("coverageRole");
  return {
    name,
    type,
    trackedFromMonth,
    trackedThroughMonth,
    coverageRoles: formString(formData, "coverageMode") === "custom"
      ? headlineMetrics.filter((metric) => roles.includes(metric)).join(",")
      : null,
    institution: formString(formData, "institution") || null,
    last4: last4 || null,
    notes: formString(formData, "notes") || null
  };
}

export async function createAccountAction(formData: FormData) {
  await prisma.account.create({ data: readAccountMetadata(formData) });
  revalidateCorePages();
  redirect("/accounts");
}

export async function updateAccountAction(formData: FormData) {
  await prisma.account.updateMany({
    where: { id: formString(formData, "id") },
    data: readAccountMetadata(formData)
  });
  revalidateCorePages();
  redirect("/accounts");
}

export async function createCategoryAction(formData: FormData) {
  const name = formString(formData, "name");
  const parentCategoryId = formString(formData, "parentCategoryId") || null;
  const transactionType = formString(formData, "transactionType") || TransactionType.expense;
  const expected = formString(formData, "expectedMonthlyAmount");
  if (expected && !/^\d{1,12}(?:\.\d{1,2})?$/.test(expected)) redirect("/categories?issue=target");
  if (!name || name.includes("›") || name.toUpperCase() === "REVIEW") redirect("/categories?issue=name");
  if (!isCategoryType(transactionType)) redirect("/categories?issue=type");
  const created = await prisma.$transaction(async (db) => {
    const parent = parentCategoryId ? await db.category.findFirst({
      where: { id: parentCategoryId, active: true, parentCategoryId: null }, select: { transactionType: true }
    }) : null;
    if (parentCategoryId && !parent) return false;
    const siblings = await db.category.findMany({ where: { parentCategoryId }, select: { name: true } });
    if (siblings.some((item) => item.name.toLowerCase() === name.toLowerCase())) return false;
    await db.category.create({
      data: {
        name, parentCategoryId, transactionType: parent?.transactionType ?? transactionType,
        expectedMonthlyAmount: expected || null,
        color: formString(formData, "color") || null,
        icon: formString(formData, "icon") || null
      }
    });
    return true;
  });
  if (!created) redirect("/categories?issue=name");
  revalidateCorePages();
  revalidatePath("/settings/playground");
  redirect("/categories");
}

export async function createRuleAction(formData: FormData) {
  await prisma.categorizationRule.create({
    data: {
      name: formString(formData, "name") || null,
      matchText: formString(formData, "matchText").toLowerCase(),
      matchType: formString(formData, "matchType") as MatchType,
      accountId: formString(formData, "accountId") || null,
      merchantName: formString(formData, "merchantName") || null,
      categoryId: await activeCategoryId(formData),
      transactionType: (formString(formData, "transactionType") || null) as TransactionType | null,
      priority: formNumber(formData, "priority") || 100,
      active: !formBoolean(formData, "inactive"),
      createdFromManualAction: formBoolean(formData, "createdFromManualAction")
    }
  });

  revalidateCorePages();
  redirect("/rules");
}

export async function resumeExpenseRuleAction(formData: FormData) {
  const categoryId = await activeCategoryId(formData);
  if (!categoryId) return;
  await prisma.categorizationRule.updateMany({
    where: {
      id: formString(formData, "id"), active: false, category: { active: false },
      transactionType: TransactionType.expense
    },
    data: { categoryId, subcategory: null, active: true }
  });
  revalidateCorePages();
}

export async function deleteRuleAction(formData: FormData) {
  await prisma.categorizationRule.delete({
    where: { id: formString(formData, "id") }
  });

  revalidateCorePages();
  redirect("/rules");
}

async function readStatement(file: File, fileType: NonNullable<ReturnType<typeof statementFileType>>, password?: string) {
  let metadata: ImportMetadata = { headers: [], rows: [] };
  let endings: string[] = [];
  try {
    if (fileType === "pdf") {
      const { readCreditCardPdf } = await import("@/lib/finance/credit-card-pdf");
      const parsed = await readCreditCardPdf(await file.arrayBuffer(), password);
      if (parsed) {
        metadata = { headers: ["Date", "Description", "Amount", "Direction"], rows: parsed.rows, sourceSkipped: parsed.skipped, sourceIssues: parsed.issues, pdfParsers: parsed.parsers };
        endings = parsed.endings;
        if (!parsed.rows.length) metadata.error = "No readable transactions were extracted from this PDF. Try a CSV or Excel export.";
      } else {
        metadata.error = "Use an HDFC or ICICI credit-card statement PDF, or upload a CSV or Excel export.";
      }
    } else {
      metadata = await parseWorkbookFile(file, password);
      if (fileType === "csv") {
        // Card numbers are printed in the statement headings, before the transaction data.
        endings = maskedStatementEndings((await file.slice(0, 16384).text()).split(/\r?\n/)
          .filter((line) => !/^\s*["']?\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/.test(line)).join("\n"));
      }
      if (metadata.portfolioReport) metadata.error = "This is an INDmoney USD trades report. Import it under Portfolio.";
      else if (!metadata.rows.length) metadata.error = "No transaction rows found.";
    }
    metadata.detectedMapping = detectColumnMapping(metadata.headers);
  } catch (error) {
    if (error instanceof Error && (
      (fileType === "pdf" && error.name === "PasswordException")
      || (file.name.toLowerCase().endsWith(".xlsx") && [workbookPasswordRequired, workbookPasswordIncorrect].includes(error.message))
    )) {
      return {
        metadata, endings,
        passwordError: password ? "The password is incorrect. Try again." : "This file is password-protected. Enter its password to continue."
      };
    }
    metadata.error = "Could not read this statement file.";
  }
  return { metadata, endings };
}

function validStatementFile(file: FormDataEntryValue | null): file is File {
  return file instanceof File && file.size > 0 && file.size <= maxStatementBytes;
}

export async function suggestStatementAccountAction(formData: FormData) {
  const file = formData.get("file");
  if (!validStatementFile(file)) return;
  const fileType = statementFileType(file.name);
  if (!fileType) return;
  const [accounts, { metadata, endings }] = await Promise.all([
    prisma.account.findMany({ where: { active: true }, select: { id: true, name: true, institution: true, type: true, last4: true } }),
    readStatement(file, fileType)
  ]);
  const layouts = fileType !== "pdf" && !metadata.error && metadata.detectedMapping?.date
    ? await accountsWithSavedImportLayout(accounts.map(({ id }) => id), fileType, metadata.headers)
    : [];
  return suggestStatementAccount(file.name, accounts, endings, layouts) ??
    (metadata.pdfParsers?.length === 1 ? matchPdfIssuer(metadata.pdfParsers[0], accounts, endings) : undefined);
}

export async function uploadBatchStatementAction(formData: FormData) {
  const file = formData.get("file");
  if (!validStatementFile(file)) return { error: "Choose a readable statement under 10 MB." };
  const fileType = statementFileType(file.name);
  if (!fileType) return { error: "Choose a CSV, Excel, or supported credit-card PDF." };
  const batchId = formString(formData, "batchId");
  const entry = formString(formData, "entry");
  if (!/^[a-f0-9-]{36}$/i.test(batchId) || !/^\d{1,9}$/.test(entry)) return { error: "Invalid upload batch." };

  const sourceAccountId = formString(formData, "sourceAccountId");
  const account = await prisma.account.findFirst({ where: { id: sourceAccountId, active: true } });
  if (!account) return { error: "Choose an active account." };
  if (fileType === "pdf" && account.type !== AccountType.credit_card) return { error: "Choose a credit-card account for a PDF." };

  const id = `${batchId}-${entry}`;
  const existing = await prisma.statementImport.findUnique({ where: { id }, select: { sourceAccountId: true, filename: true } });
  if (existing) {
    if (existing.sourceAccountId === sourceAccountId && existing.filename === file.name) return { id };
    return { error: "This file was already uploaded with a different assignment." };
  }

  const password = formData.get("statementPassword");
  const { metadata, passwordError } = await readStatement(file, fileType, typeof password === "string" ? password : undefined);
  if (passwordError) {
    return { needsPassword: true, error: passwordError };
  }
  const mapping = !metadata.error && (fileType !== "pdf"
    ? await getAccountImportMapping(sourceAccountId, fileType, metadata.headers) ?? metadata.detectedMapping
    : metadata.detectedMapping);
  const preview = mapping && mapping.date && mapping.description && (mapping.amount || mapping.debit || mapping.credit)
    && (account.type !== AccountType.investment || mapping.investmentActivity)
    ? await importPreviewData(metadata, mapping, account) : null;

  await prisma.statementImport.upsert({
    where: { id },
    update: {},
    create: {
      id,
      batchId,
      filename: file.name,
      sourceAccountId,
      fileType,
      importStatus: metadata.error ? ImportStatus.failed : ImportStatus.pending,
      rowCount: metadata.rows.length + (metadata.sourceSkipped ?? 0),
      rawMetadata: serializeImportMetadata(metadata),
      ...preview
    }
  });

  revalidatePath("/import");
  return { id };
}

const ledgerEvidence = { id: true, date: true, amount: true, normalizedDescription: true, rawDescription: true, direction: true, accountId: true } as const;
const ledgerOrder = [{ date: "asc" }, { id: "asc" }] satisfies Prisma.TransactionOrderByWithRelationInput[];

async function importPreviewData(metadata: ImportMetadata, mapping: ImportColumnMapping, account: { id: string; type: AccountType }, start = "", end = "") {
  const range = statementRange(start, end) ?? undefined;
  const [rules, scopedRules, existingTransactions, observations, dividendCategory] = await Promise.all([
    prisma.categorizationRule.findMany({
      where: { active: true, category: { active: true } },
      orderBy: { priority: "asc" }
    }),
    prisma.scopedTypeRule.findMany({ where: { accountId: account.id } }),
    prisma.transaction.findMany({ where: { accountId: account.id }, select: { ...ledgerEvidence, type: true }, orderBy: ledgerOrder }),
    prisma.statementRowObservation.findMany({ where: { accountId: account.id } }),
    prisma.category.findFirst({ where: { name: dividendGroup, parentCategoryId: null, active: true }, select: { id: true } })
  ]);

  const { previewRows, rowIssues } = inspectImportRows({
    rawData: {
      headers: metadata.headers,
      rows: metadata.rows
    },
    mapping,
    accountId: account.id,
    accountType: account.type,
    rules, scopedRules,
    dividendCategoryId: dividendCategory?.id,
    existingTransactions
  });

  const reconciliation = reconcileStatement(previewRows, existingTransactions, range, {}, observations);
  return {
    importStatus: ImportStatus.parsed,
    errorCount: rowIssues.length + (metadata.sourceSkipped ?? 0),
    parsedTransactionCount: previewRows.length,
    duplicateCount: reconciliation.rows.filter((row) => row.status === "matched").length,
    rawMetadata: serializeImportMetadata({ ...metadata, appliedMapping: mapping, previewRows: previewRows.map((row, index) => ({ ...row, duplicate: reconciliation.rows[index].status === "matched" })), rowIssues, reconciliation })
  };
}

export async function applyImportMappingAction(formData: FormData) {
  const importId = formString(formData, "importId");
  const statementImport = await prisma.statementImport.findUnique({
    where: { id: importId },
    include: { sourceAccount: true }
  });

  if (!statementImport || statementImport.importStatus === ImportStatus.imported) {
    redirect("/import");
  }

  const metadata = parseImportMetadata(statementImport.rawMetadata);
  if (!metadata || metadata.error) {
    redirect("/import");
  }

  const mapping = readImportMapping(formData, metadata.headers);

  await prisma.statementImport.updateMany({
    where: { id: importId, importStatus: { in: [ImportStatus.pending, ImportStatus.parsed] } },
    data: await importPreviewData(metadata, mapping, statementImport.sourceAccount, statementImport.rangeStart ?? "", statementImport.rangeEnd ?? "")
  });

  revalidatePath("/import");
  redirect(importWorkspacePath(importId, formData));
}

export async function setStatementRangeAction(formData: FormData) {
  const id = formString(formData, "importId");
  const range = statementRange(formString(formData, "rangeStart"), formString(formData, "rangeEnd"));
  const statement = await prisma.statementImport.findUnique({ where: { id }, include: { sourceAccount: true } });
  const metadata = parseImportMetadata(statement?.rawMetadata ?? null);
  if (!range || !statement || !metadata?.previewRows?.length ||
    (statement.importStatus !== "parsed" && statement.importStatus !== "imported")) redirect(importWorkspacePath(id, formData));
  const outside = metadata.previewRows.some((row) => row.date.slice(0, 10) < range.start || row.date.slice(0, 10) > range.end);
  if (outside) {
    const target = importWorkspacePath(id, formData).replace("#", "&rangeError=1#");
    redirect(target as Route);
  }
  if (statement.importStatus === "imported") {
    // A receipt can gain coverage dates after confirmation without writing ledger rows.
    const [ledger, observations] = await Promise.all([
      prisma.transaction.findMany({ where: { accountId: statement.sourceAccountId }, select: ledgerEvidence, orderBy: ledgerOrder }),
      prisma.statementRowObservation.findMany({ where: { accountId: statement.sourceAccountId } })
    ]);
    const reconciliation = reconcileStatement(metadata.previewRows, ledger, range, {}, observations);
    await prisma.statementImport.updateMany({ where: { id, updatedAt: statement.updatedAt }, data: {
      rangeStart: range.start, rangeEnd: range.end,
      rawMetadata: serializeImportMetadata({ ...metadata, reconciliation })
    } });
  } else if (metadata.appliedMapping) {
    await prisma.statementImport.updateMany({ where: { id, importStatus: "parsed" }, data: {
      rangeStart: range.start, rangeEnd: range.end,
      ...await importPreviewData(metadata, metadata.appliedMapping, statement.sourceAccount, range.start, range.end)
    } });
  }
  revalidateCorePages();
  redirect(importWorkspacePath(id, formData));
}

async function confirmStatement(importId: string, includeDuplicates: boolean, readyOnly = false, choices: Record<number, string> = {}, decisions?: ImportDecisions) {
  return prisma.$transaction(async (database) => {
    const statement = await database.statementImport.findUnique({ where: { id: importId } });
    if (!statement || statement.importStatus !== ImportStatus.parsed || (readyOnly && statement.errorCount > 0)) return null;
    const metadata = parseImportMetadata(statement.rawMetadata);
    const preview = metadata?.previewRows;
    if (!metadata || !preview?.length) return null;
    if (decisions && statement.updatedAt.toISOString() !== decisions.updatedAt) return false;
    const range = statementRange(statement.rangeStart ?? "", statement.rangeEnd ?? "") ?? undefined;
    if (range && preview.some((row) => row.date.slice(0, 10) < range.start || row.date.slice(0, 10) > range.end)) return false;

    const existing = await database.transaction.findMany({ where: { accountId: statement.sourceAccountId }, select: ledgerEvidence, orderBy: ledgerOrder });
    const previousMatches = await database.statementRowObservation.findMany({ where: { accountId: statement.sourceAccountId } });
    const unresolved = reconcileStatement(preview, existing, range, {}, previousMatches);
    const acceptedChoices = Object.fromEntries(Object.entries(choices).filter(([index, target]) => {
      const row = unresolved.rows[Number(index)];
      return row?.status === "ambiguous" && (target === "new" || row.candidates?.includes(target));
    }));
    const reconciliation = reconcileStatement(preview, existing, range, acceptedChoices, previousMatches);
    if (reconciliation.rows.some((row) => row.status === "ambiguous")) {
      await database.statementImport.update({ where: { id: importId }, data: { rawMetadata: serializeImportMetadata({ ...metadata, reconciliation: unresolved }) } });
      return false;
    }
    const observations = reconciliation.rows.flatMap((row, index) => row.transactionId && (!includeDuplicates || range)
      ? [{ index, transactionId: row.transactionId, reason: row.reason ?? "description" }] : []);
    const skippedDuplicateIndexes = observations.map(({ index }) => index);
    const skipped = new Set(skippedDuplicateIndexes);
    const rules = await database.scopedTypeRule.findMany({ where: { accountId: statement.sourceAccountId } });
    const rows = new Map<number, ImportWriteRow>();
    preview.forEach(({ duplicate: _duplicate, dataRow: _dataRow, date, baseType, typeDecision: _decision, ...row }, index) => {
      if (skipped.has(index)) return;
      const candidate = { ...row, accountId: statement.sourceAccountId, type: baseType ?? row.type };
      const rule = findScopedTypeRule(candidate, rules);
      rows.set(index, { ...candidate, type: rule?.type ?? candidate.type, typeDecision: rule ? `rule:${rule.id}` : null, date: new Date(date), sourceFileId: importId });
    });
    if (decisions && !await reviewImportRows(database, statement.sourceAccountId, rows, decisions)) return false;
    const writes = [...rows.values()];
    const independent = writes.filter(row => !row.refundExpenseId);
    const linkedRefunds = writes.filter(row => row.refundExpenseId);
    if (independent.length) await database.transaction.createMany({ data: independent });
    if (linkedRefunds.length) await database.transaction.createMany({ data: linkedRefunds });
    const aliases = observations.filter(({ reason }) => reason !== "description");
    if (aliases.length) await database.statementRowObservation.createMany({ data: aliases.map(({ index, transactionId }) => ({
      statementId: importId, rowIndex: index, transactionId, accountId: statement.sourceAccountId,
      normalizedDescription: preview[index].normalizedDescription
    })) });
    await database.statementImport.update({
      where: { id: importId, importStatus: ImportStatus.parsed },
      data: {
        importStatus: ImportStatus.imported, importedAt: new Date(),
        duplicateCount: skippedDuplicateIndexes.length,
        rawMetadata: serializeImportMetadata({
          ...metadata, reconciliation,
          previewRows: preview.map((row, index) => {
            const saved = decisions && rows.get(index);
            return saved ? { ...row, type: saved.type, categoryId: saved.categoryId ?? null } : row;
          }),
          confirmation: {
            skippedDuplicateIndexes, observations,
            refunds: [...rows].flatMap(([index, row]) => row.refundExpenseId ? [{ index, purchaseId: row.refundExpenseId }] : [])
          }
        })
      }
    });
    return true;
  }).catch((error: unknown) => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P1008", "P2034", "P2025"].includes(error.code)) return null;
    throw error;
  });
}

export async function confirmImportAction(formData: FormData) {
  const importId = formString(formData, "importId");
  const choices = Object.fromEntries([...formData].flatMap(([key, value]) =>
    /^match-\d+$/.test(key) && typeof value === "string" ? [[Number(key.slice(6)), value]] : []));
  const readSelections = (field: string) => Object.fromEntries([...formData].flatMap(([key, value]) =>
    key.startsWith(field) && /^\d+$/.test(key.slice(field.length)) && typeof value === "string" && value
      ? [[Number(key.slice(field.length)), value]] : []));
  const categories = readSelections("category-");
  const refunds = readSelections("refund-");
  const decisions = Object.keys(categories).length || Object.keys(refunds).length
    ? { categories, refunds, updatedAt: formString(formData, "previewVersion") } : undefined;
  const ok = await confirmStatement(importId, formBoolean(formData, "includeDuplicates"), false, choices, decisions);
  revalidateCorePages();
  const target = importWorkspacePath(importId, formData);
  redirect(ok ? target : target.replace("#", "&reconcile=1#") as Route);
}

export async function confirmBatchStatementsAction(formData: FormData) {
  const batchId = formString(formData, "batchId");
  const ready = await prisma.statementImport.findMany({
    where: { batchId, importStatus: ImportStatus.parsed, errorCount: 0, parsedTransactionCount: { gt: 0 } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true }
  });
  // Confirm in order so statements within this batch can match earlier ledger additions.
  for (const { id } of ready) await confirmStatement(id, false, true);
  revalidateCorePages();
  const query = new URLSearchParams({ batch: batchId, month: resolveImportMonth(formString(formData, "coverageMonth")).selected });
  redirect((`/import?${query}#batch-review`) as Route);
}

function queuePath(transactionId: string) {
  return (`/categorize?${new URLSearchParams({ transaction: transactionId })}`) as Route;
}

export async function skipQueueTransactionAction(formData: FormData) {
  const currentId = formString(formData, "transactionId");
  const where = { ...categorizationQueueWhere, id: { not: currentId } };
  const next = await prisma.$transaction(async (database) => {
    const count = await database.transaction.count({ where });
    if (!count) return null;
    return database.transaction.findFirst({
      where,
      orderBy: { id: "asc" },
      skip: Math.floor(Math.random() * count),
      select: { id: true }
    });
  });
  redirect(queuePath(next?.id ?? currentId));
}

export async function categorizeTransactionAction(formData: FormData) {
  const transactionId = formString(formData, "transactionId");
  const transaction = await prisma.transaction.findUnique({ where: { id: transactionId }, select: { type: true } });
  if (!transaction) redirect("/categorize");
  const categoryId = await activeCategoryId(formData, "categoryId", undefined, transaction.type);

  await prisma.transaction.updateMany({
    where: { id: transactionId, type: transaction.type },
    data: {
      categoryId: categoryId || null,
      subcategory: null,
      confidence: ConfidenceLevel.manual
    }
  });

  revalidateCorePages();
  redirect("/categorize");
}

export async function createRuleFromDecisionAction(formData: FormData) {
  const transactionId = formString(formData, "transactionId");
  const transaction = await prisma.transaction.findUnique({
    where: { id: transactionId }
  });

  if (!transaction?.categoryId || !await prisma.category.findFirst({ where: { id: transaction.categoryId, active: true } })) {
    redirect("/categorize");
  }

  const normalizedText = transaction.normalizedDescription;

  await prisma.categorizationRule.create({
    data: {
      name: `Auto rule for ${transaction.rawDescription}`,
      matchText: normalizedText,
      matchType: MatchType.exact,
      accountId: transaction.accountId,
      categoryId: transaction.categoryId,
      transactionType: transaction.type,
      priority: 50,
      createdFromManualAction: true
    }
  });

  revalidateCorePages();
  redirect("/categorize");
}

export async function recategorizeUncategorizedAction(formData: FormData) {
  const transactionId = formString(formData, "transactionId");
  const transaction = await prisma.transaction.findUnique({
    where: { id: transactionId }
  });

  if (!transaction) {
    redirect("/categorize");
  }

  const rules = await prisma.categorizationRule.findMany({
    where: { active: true, category: { active: true } },
    orderBy: { priority: "asc" }
  });

  const suggested = applyCategorizationRules(
    {
      date: transaction.date,
      amount: Number(transaction.amount),
      direction: transaction.direction,
      rawDescription: transaction.rawDescription,
      normalizedDescription: transaction.normalizedDescription,
      merchantName: transaction.merchantName,
      type: transaction.type,
      confidence: transaction.confidence,
      accountId: transaction.accountId
    },
    rules
  );

  if (suggested) {
    await prisma.transaction.updateMany({
      where: { ...categorizationQueueWhere, id: transactionId },
      data: {
        categoryId: suggested.categoryId,
        subcategory: suggested.subcategory,
        confidence: ConfidenceLevel.high
      }
    });
  }

  revalidateCorePages();
  redirect(queuePath(transactionId));
}

"use server";

import {
  ConfidenceLevel,
  ImportStatus,
  MatchType,
  TransactionDirection,
  TransactionType
} from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  buildImportPreview,
  detectColumnMapping,
  parseImportMetadata,
  parseWorkbookFile,
  serializeImportMetadata
} from "@/lib/finance/import";
import { applyCategorizationRules, normalizeCandidateTransaction } from "@/lib/finance";
import { prisma } from "@/lib/prisma";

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

function revalidateCorePages() {
  ["/dashboard", "/transactions", "/import", "/categorize", "/rules", "/accounts", "/categories", "/reports/monthly"].forEach(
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

  await prisma.transaction.create({
    data: {
      date,
      amount,
      direction: normalized.direction,
      accountId,
      merchantName: normalized.merchantName,
      rawDescription,
      normalizedDescription: normalized.normalizedDescription,
      type: (formString(formData, "type") || normalized.type) as TransactionType,
      categoryId: formString(formData, "categoryId") || null,
      confidence: ConfidenceLevel.manual,
      isShared: formBoolean(formData, "isShared"),
      personalShareAmount: formBoolean(formData, "isShared") ? formNumber(formData, "personalShareAmount") || null : null,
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
  const month = formString(formData, "month");
  const rawDescription = formString(formData, "rawDescription");
  const direction = formString(formData, "direction") as TransactionDirection;
  const date = new Date(formString(formData, "date"));
  const amount = formNumber(formData, "amount");

  const normalized = normalizeCandidateTransaction({
    date,
    amount,
    direction,
    rawDescription
  });

  await prisma.transaction.update({
    where: { id },
    data: {
      date,
      amount,
      direction,
      accountId: formString(formData, "accountId"),
      rawDescription,
      normalizedDescription: normalized.normalizedDescription,
      merchantName: normalized.merchantName,
      type: formString(formData, "type") as TransactionType,
      categoryId: formString(formData, "categoryId") || null,
      isShared: formBoolean(formData, "isShared"),
      personalShareAmount: formBoolean(formData, "isShared") ? formNumber(formData, "personalShareAmount") || null : null,
      excludeFromSpending: formBoolean(formData, "excludeFromSpending"),
      excludeReason: formString(formData, "excludeReason") || null,
      notes: formString(formData, "notes") || null,
      confidence: ConfidenceLevel.manual
    }
  });

  revalidateCorePages();
  redirect(`/transactions?month=${month || ""}`);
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
  const month = formString(formData, "month");

  const data: Record<string, unknown> = {};

  if (action === "setCategory") {
    data.categoryId = formString(formData, "bulkCategoryId") || null;
    data.confidence = ConfidenceLevel.manual;
  }

  if (action === "setType") {
    data.type = formString(formData, "bulkType") as TransactionType;
    data.confidence = ConfidenceLevel.manual;
  }

  if (action === "markShared") {
    data.isShared = true;
  }

  if (action === "exclude") {
    data.excludeFromSpending = true;
    data.excludeReason = "Bulk excluded";
  }

  await prisma.transaction.updateMany({
    where: { id: { in: ids } },
    data
  });

  revalidateCorePages();
  redirect(`/transactions?month=${month || ""}`);
}

export async function createSharedAdjustmentAction(formData: FormData) {
  const month = formString(formData, "month");
  const [year, monthIndex] = month.split("-").map(Number);
  const start = new Date(Date.UTC(year, monthIndex - 1, 1));
  const end = new Date(Date.UTC(year, monthIndex, 0, 23, 59, 59, 999));

  await prisma.sharedAdjustment.create({
    data: {
      monthStart: start,
      monthEnd: end,
      categoryId: formString(formData, "categoryId") || null,
      description: formString(formData, "description"),
      amount: formNumber(formData, "amount"),
      adjustmentType: formString(formData, "adjustmentType") as "reduce_expense" | "increase_expense",
      notes: formString(formData, "notes") || null
    }
  });

  revalidateCorePages();
  redirect(`/transactions?month=${month}`);
}

export async function createAccountAction(formData: FormData) {
  await prisma.account.create({
    data: {
      name: formString(formData, "name"),
      type: formString(formData, "type") as never,
      institution: formString(formData, "institution") || null,
      last4: formString(formData, "last4") || null,
      notes: formString(formData, "notes") || null
    }
  });

  revalidateCorePages();
  redirect("/accounts");
}

export async function createCategoryAction(formData: FormData) {
  await prisma.category.create({
    data: {
      name: formString(formData, "name"),
      parentCategoryId: formString(formData, "parentCategoryId") || null,
      expectedMonthlyAmount: formString(formData, "expectedMonthlyAmount")
        ? formNumber(formData, "expectedMonthlyAmount")
        : null,
      color: formString(formData, "color") || null,
      icon: formString(formData, "icon") || null
    }
  });

  revalidateCorePages();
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
      categoryId: formString(formData, "categoryId"),
      subcategory: formString(formData, "subcategory") || null,
      transactionType: (formString(formData, "transactionType") || null) as TransactionType | null,
      priority: formNumber(formData, "priority") || 100,
      active: !formBoolean(formData, "inactive"),
      createdFromManualAction: formBoolean(formData, "createdFromManualAction")
    }
  });

  revalidateCorePages();
  redirect("/rules");
}

export async function deleteRuleAction(formData: FormData) {
  await prisma.categorizationRule.delete({
    where: { id: formString(formData, "id") }
  });

  revalidateCorePages();
  redirect("/rules");
}

export async function uploadStatementAction(formData: FormData) {
  const file = formData.get("file");
  if (!(file instanceof File) || !file.size) {
    redirect("/import");
  }

  const sourceAccountId = formString(formData, "sourceAccountId");
  const rawData = await parseWorkbookFile(file);
  const detectedMapping = detectColumnMapping(rawData.headers);

  const importRecord = await prisma.statementImport.create({
    data: {
      filename: file.name,
      sourceAccountId,
      fileType: file.name.toLowerCase().endsWith(".xlsx") ? "xlsx" : "csv",
      importStatus: ImportStatus.pending,
      rowCount: rawData.rows.length,
      rawMetadata: serializeImportMetadata({
        ...rawData,
        detectedMapping
      })
    }
  });

  revalidatePath("/import");
  redirect(`/import?importId=${importRecord.id}`);
}

export async function applyImportMappingAction(formData: FormData) {
  const importId = formString(formData, "importId");
  const statementImport = await prisma.statementImport.findUnique({
    where: { id: importId }
  });

  if (!statementImport) {
    redirect("/import");
  }

  const metadata = parseImportMetadata(statementImport.rawMetadata);
  if (!metadata) {
    redirect("/import");
  }

  const mapping = {
    date: formString(formData, "date") || undefined,
    description: formString(formData, "description") || undefined,
    debit: formString(formData, "debit") || undefined,
    credit: formString(formData, "credit") || undefined,
    amount: formString(formData, "amount") || undefined,
    direction: formString(formData, "direction") || undefined
  };

  const [rules, existingTransactions] = await Promise.all([
    prisma.categorizationRule.findMany({
      where: { active: true },
      orderBy: { priority: "asc" }
    }),
    prisma.transaction.findMany({
      where: { accountId: statementImport.sourceAccountId },
      select: {
        date: true,
        amount: true,
        accountId: true,
        normalizedDescription: true
      }
    })
  ]);

  const previewRows = buildImportPreview({
    rawData: {
      headers: metadata.headers,
      rows: metadata.rows
    },
    mapping,
    accountId: statementImport.sourceAccountId,
    rules,
    existingTransactions
  });

  await prisma.statementImport.update({
    where: { id: importId },
    data: {
      importStatus: ImportStatus.parsed,
      parsedTransactionCount: previewRows.length,
      duplicateCount: previewRows.filter((row) => row.duplicate).length,
      rawMetadata: serializeImportMetadata({
        ...metadata,
        appliedMapping: mapping,
        previewRows
      })
    }
  });

  const saveTemplateName = formString(formData, "saveTemplateName");
  if (saveTemplateName) {
    await prisma.importTemplate.create({
      data: {
        name: saveTemplateName,
        sourceAccountId: statementImport.sourceAccountId,
        mappingJson: JSON.stringify(mapping)
      }
    });
  }

  revalidatePath("/import");
  redirect(`/import?importId=${importId}`);
}

export async function confirmImportAction(formData: FormData) {
  const importId = formString(formData, "importId");
  const includeDuplicates = formBoolean(formData, "includeDuplicates");
  const statementImport = await prisma.statementImport.findUnique({
    where: { id: importId }
  });

  if (!statementImport) {
    redirect("/import");
  }

  const metadata = parseImportMetadata(statementImport.rawMetadata);
  const previewRows = metadata?.previewRows ?? [];

  await prisma.transaction.createMany({
    data: previewRows
      .filter((row) => includeDuplicates || !row.duplicate)
      .map((row) => ({
        date: new Date(row.date),
        amount: row.amount,
        direction: row.direction,
        accountId: statementImport.sourceAccountId,
        merchantName: row.merchantName,
        rawDescription: row.rawDescription,
        normalizedDescription: row.normalizedDescription,
        type: row.type as TransactionType,
        categoryId: row.categoryId,
        subcategory: row.subcategory,
        confidence: row.confidence,
        sourceFileId: statementImport.id
      }))
  });

  await prisma.statementImport.update({
    where: { id: importId },
    data: {
      importStatus: ImportStatus.imported,
      importedAt: new Date()
    }
  });

  revalidateCorePages();
  redirect("/transactions");
}

export async function categorizeTransactionAction(formData: FormData) {
  const transactionId = formString(formData, "transactionId");
  const categoryId = formString(formData, "categoryId");

  await prisma.transaction.update({
    where: { id: transactionId },
    data: {
      categoryId: categoryId || null,
      type: categoryId ? TransactionType.expense : TransactionType.unknown,
      confidence: ConfidenceLevel.manual
    }
  });

  revalidateCorePages();
  redirect("/categorize");
}

export async function createRuleFromDecisionAction(formData: FormData) {
  const transactionId = formString(formData, "transactionId");
  const strategy = formString(formData, "strategy");
  const transaction = await prisma.transaction.findUnique({
    where: { id: transactionId }
  });

  if (!transaction || !transaction.categoryId) {
    redirect("/categorize");
  }

  const normalizedText = transaction.normalizedDescription;
  const firstToken = normalizedText.split(" ")[0];

  await prisma.categorizationRule.create({
    data: {
      name: `Auto rule for ${transaction.rawDescription}`,
      matchText: strategy === "exact" ? normalizedText : firstToken,
      matchType: strategy === "exact" ? MatchType.exact : MatchType.contains,
      accountId: strategy === "same-account" ? transaction.accountId : null,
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
    where: { active: true },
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
    await prisma.transaction.update({
      where: { id: transactionId },
      data: {
        categoryId: suggested.categoryId,
        subcategory: suggested.subcategory,
        confidence: ConfidenceLevel.high
      }
    });
  }

  revalidateCorePages();
  redirect("/categorize");
}

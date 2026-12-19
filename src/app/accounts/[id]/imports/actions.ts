"use server";

import { revalidatePath } from "next/cache";

import { saveAccountImportMapping } from "@/lib/finance/account-import-mapping";
import type { ImportColumnMapping } from "@/lib/finance/import-columns";
import { inspectImportRows, parseImportMetadata, readImportMapping, summarizeImportRows } from "@/lib/finance/import";
import { prisma } from "@/lib/prisma";

export type AccountMappingResult = {
  mapping?: ImportColumnMapping;
  saved?: boolean;
  error?: string;
  count?: number;
  skipped?: number;
  totals?: ReturnType<typeof summarizeImportRows>;
  rows?: ReturnType<typeof inspectImportRows>["previewRows"];
  issues?: ReturnType<typeof inspectImportRows>["rowIssues"];
};

export async function testAccountMapping(
  accountId: string,
  sampleId: string,
  _previous: AccountMappingResult,
  formData: FormData
): Promise<AccountMappingResult> {
  const sample = await prisma.statementImport.findFirst({
    where: { id: sampleId, sourceAccountId: accountId, fileType: { in: ["csv", "xlsx"] } },
    include: { sourceAccount: { select: { type: true } } }
  });
  const metadata = parseImportMetadata(sample?.rawMetadata ?? null);
  if (!sample || !metadata?.rows.length || metadata.error) return { error: "Choose a readable CSV or Excel sample." };

  const mapping = readImportMapping(formData, metadata.headers);
  if (!mapping.date || !mapping.description || !(mapping.amount || mapping.debit || mapping.credit)) {
    return { mapping, error: "Map a date, a description, and either an amount or debit and credit columns." };
  }

  const { previewRows, rowIssues } = inspectImportRows({
    rawData: metadata,
    mapping,
    accountId,
    accountType: sample.sourceAccount.type,
    rules: [],
    existingTransactions: []
  });

  const saveRequested = formData.get("intent") === "save";
  const saved = saveRequested && previewRows.length > 0;
  if (saved) {
    await saveAccountImportMapping(accountId, sample.fileType, metadata.headers, mapping);
    revalidatePath("/import");
  }

  return {
    mapping,
    saved,
    error: saveRequested && !saved ? "The mapping must parse at least one sample row before it can be saved." : undefined,
    count: previewRows.length,
    skipped: rowIssues.length,
    totals: summarizeImportRows(previewRows),
    rows: previewRows.slice(0, 8),
    issues: rowIssues.slice(0, 8)
  };
}

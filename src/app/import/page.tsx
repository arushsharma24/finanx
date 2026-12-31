import Link from "next/link";

import { sources } from "@/lib/finance/destinations";
import { createMonthPeriod } from "@/lib/finance/period";

import { applyImportMappingAction, confirmBatchStatementsAction, confirmImportAction, setStatementRangeAction } from "@/app/actions";
import { ImportMappingFields } from "@/components/finance/import-mapping-fields";
import { ImportCoverage } from "@/components/finance/import-coverage";
import { StatementReceipt } from "@/components/finance/statement-receipt";
import { StatementUploadForm } from "@/components/finance/statement-upload-form";
import { AppShell } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { getAccountImportMapping } from "@/lib/finance/account-import-mapping";
import { resolveImportMonth } from "@/lib/finance/import-coverage";
import { statementReview } from "@/lib/finance/import-review";
import { parseImportMetadata } from "@/lib/finance/import";
import { getReferenceData } from "@/lib/finance/queries";
import { prisma } from "@/lib/prisma";

export default async function ImportPage({
  searchParams
}: {
  searchParams?: Promise<{ importId?: string; error?: string; mapping?: string; month?: string; account?: string; batch?: string; receiptPage?: string; receiptView?: string; reconcile?: string; rangeError?: string }>;
}) {
  const params = (await searchParams) ?? {};
  const batchId = typeof params.batch === "string" && /^[a-f0-9-]{36}$/i.test(params.batch) ? params.batch : undefined;
  const receiptRelations = { sourceAccount: true, _count: { select: { transactions: true } } } as const;
  const [{ accounts }, recentImports, selectedImport, batchImports] = await Promise.all([
    getReferenceData(),
    prisma.statementImport.findMany({
      select: {
        id: true, filename: true, batchId: true, importStatus: true, parsedTransactionCount: true,
        sourceAccount: { select: { name: true } }
      },
      orderBy: { createdAt: "desc" },
      take: 8
    }),
    params.importId
      ? prisma.statementImport.findUnique({
          where: { id: params.importId },
          include: receiptRelations
        })
      : Promise.resolve(null),
    batchId ? prisma.statementImport.findMany({
      where: { batchId },
      select: {
        id: true, filename: true, importStatus: true, errorCount: true, parsedTransactionCount: true, duplicateCount: true, rawMetadata: true,
        sourceAccount: { select: { name: true } }, _count: { select: { transactions: true } }
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }]
    }) : Promise.resolve([])
  ]);
  const defaultBatchStatement = batchImports.find((statement) => statement.importStatus !== "imported") ?? batchImports[0];
  const activeImport = selectedImport ?? (defaultBatchStatement
    ? await prisma.statementImport.findUnique({ where: { id: defaultBatchStatement.id }, include: receiptRelations })
    : null);
  const ambiguousImports = new Set(batchImports.filter((statement) =>
    parseImportMetadata(statement.rawMetadata)?.reconciliation?.rows.some(({ status }) => status === "ambiguous")
  ).map(({ id }) => id));
  const ready = batchImports.filter((statement) => statement.importStatus === "parsed" && statement.errorCount === 0
    && statement.parsedTransactionCount > 0 && !ambiguousImports.has(statement.id));
  const batchCount = batchImports.reduce((total, statement) => {
    if (statement.importStatus === "imported") {
      total.added += statement._count.transactions;
      total.duplicates += Math.max(0, statement.parsedTransactionCount - statement._count.transactions);
      total.unreadable += statement.errorCount;
    }
    return total;
  }, { added: 0, duplicates: 0, unreadable: 0 });
  const hasConfirmed = batchImports.some((statement) => statement.importStatus === "imported");

  const month = resolveImportMonth(params.month).selected;
  const period = createMonthPeriod(month);
  const brokerRows = await prisma.portfolioEntry.groupBy({
    by: ["source"], where: { date: { gte: period.startDate, lte: period.endDate }, action: { not: "quote" } }, _count: true
  });
  const metadata = parseImportMetadata(activeImport?.rawMetadata ?? null);

  const review = activeImport?.importStatus === "parsed" && metadata?.previewRows && params.mapping !== "1"
    ? await statementReview(activeImport.sourceAccountId, metadata) : null;
  const existingMatches = metadata?.previewRows?.filter((row) => row.duplicate).length ?? 0;
  const ambiguous = metadata?.reconciliation?.rows.flatMap((row, index) => row.status === "ambiguous" ? [{ ...row, index }] : []) ?? [];
  const savedMapping = activeImport && metadata && activeImport.fileType !== "pdf" && !metadata.appliedMapping
    ? await getAccountImportMapping(activeImport.sourceAccountId, activeImport.fileType, metadata.headers)
    : undefined;

  const receipt = activeImport && metadata && (
    <StatementReceipt statement={activeImport} ledgerCount={activeImport._count.transactions}
      metadata={metadata} month={month} batch={batchId ?? activeImport.batchId ?? undefined}
      page={params.receiptPage} view={params.receiptView} />
  );

  const rangeEditor = activeImport && metadata?.previewRows?.length ? (
    <form action={setStatementRangeAction} className="flex flex-wrap items-end gap-3 rounded-md border p-4">
      <input name="importId" type="hidden" value={activeImport.id} />
      <input name="coverageMonth" type="hidden" value={month} />
      <input name="batchId" type="hidden" value={batchId ?? activeImport.batchId ?? ""} />
      <label className="text-sm">Statement start<Input name="rangeStart" type="date" required defaultValue={activeImport.rangeStart ?? ""} /></label>
      <label className="text-sm">Statement end<Input name="rangeEnd" type="date" required defaultValue={activeImport.rangeEnd ?? ""} /></label>
      <Button type="submit" variant="outline">Reconcile statement range</Button>
      <p className="basis-full text-sm text-muted-foreground">Use the dates printed on your statement to audit overlaps and review coverage.</p>
      {params.rangeError && <p role="alert" className="basis-full text-sm text-destructive">The range must include every parsed transaction date. Check the dates or mapping.</p>}
    </form>
  ) : null;

  return (
    <AppShell pathname="/import">
      <div className="space-y-6">
        <Card id="upload" className="scroll-mt-4">
          <CardHeader>
            <CardTitle>Statement upload</CardTitle>
            <CardDescription>Upload CSV, Excel, or a supported HDFC or ICICI credit-card PDF.</CardDescription>
          </CardHeader>
          <CardContent>
            {params.error && <p className="mb-3 text-sm text-destructive">
              {params.error === "pdf-account" ? "Choose a credit-card account for a PDF statement." : "Select an active account and a supported statement file."}
            </p>}
            {accounts.length === 0
              ? <Link className="text-sm underline" href="/accounts">Add your first account</Link>
              : <StatementUploadForm accounts={accounts.map(({ id, name, type, last4 }) => ({ id, name, type, last4 }))} month={month} initialAccountId={accounts.some(({ id }) => id === params.account) ? params.account : undefined} />}
          </CardContent>
        </Card>

        <ImportCoverage requestedMonth={params.month} />
        <section className="rounded-lg border bg-card p-4 text-sm">
          <h2 className="font-bold">Optional portfolio files · {period.label}</h2>
          <p className="my-1 text-muted-foreground">Use these links for trades and NAVs. They update holdings only. Upload bank and card statements above.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            {Object.entries(sources).map(([source, label]) => <Link className="rounded-md border px-3 py-2 font-medium text-primary hover:bg-secondary"
              key={source} href={{ pathname: "/portfolio", query: { month, source }, hash: "import" }}>
              {label} · {brokerRows.find((row) => row.source === source)?._count ?? "Add file"}
            </Link>)}
          </div>
        </section>
        {batchImports.length > 0 && (
          <Card id="batch-review" className="scroll-mt-4">
            <CardHeader>
              <CardTitle>Review batch</CardTitle>
              <CardDescription>Review each file’s account and preview. Confirmation skips duplicate rows, including overlaps between files in this batch.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {hasConfirmed && (
                <p role="status" className="rounded-md border p-3 text-sm font-medium">
                  {batchCount.added} rows added · {batchCount.duplicates} duplicates skipped · {batchCount.unreadable} unreadable rows skipped
                </p>
              )}
              <ul className="divide-y">
                {batchImports.map((statement) => {
                  const status = statement.importStatus === "imported"
                    ? `${statement._count.transactions} added · ${Math.max(0, statement.parsedTransactionCount - statement._count.transactions)} duplicates skipped · ${statement.errorCount} unreadable rows`
                    : statement.importStatus === "failed" ? "Could not read file"
                    : statement.importStatus === "pending" || statement.parsedTransactionCount === 0 ? "Needs mapping review"
                    : ambiguousImports.has(statement.id) ? "Possible ledger matches need review"
                    : statement.errorCount > 0 ? `${statement.errorCount} rows need review`
                    : `${statement.parsedTransactionCount} parsed · ${statement.duplicateCount} match existing rows`;
                  return (
                    <li key={statement.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                      <div className="min-w-0">
                        <Link className="break-all font-medium text-primary underline-offset-4 hover:underline"
                          href={{ pathname: "/import", query: { batch: batchId, importId: statement.id, month }, hash: "import-workspace" }}>
                          {statement.filename}
                        </Link>
                        <p className="text-muted-foreground">{statement.sourceAccount.name} · {status}</p>
                      </div>
                      {statement.id === activeImport?.id && <span className="text-muted-foreground">Selected</span>}
                    </li>
                  );
                })}
              </ul>
              {ready.length > 0 && (
                <form action={confirmBatchStatementsAction}>
                  <input name="batchId" type="hidden" value={batchId} />
                  <input name="coverageMonth" type="hidden" value={month} />
                  <Button type="submit">Confirm {ready.length} ready {ready.length === 1 ? "statement" : "statements"}</Button>
                </form>
              )}
            </CardContent>
          </Card>
        )}

        <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,1fr)]">
          <Card id="import-workspace" className="scroll-mt-4">
            <CardHeader>
              <CardTitle>Import workspace</CardTitle>
              <CardDescription>Check transaction dates, directions, and types before confirming.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {activeImport && metadata ? (
                <>
                  <div className="rounded-2xl border bg-card/80 p-4 text-sm">
                    <p className="font-medium">{activeImport.filename}</p>
                    <p className="mt-1 text-muted-foreground">
                      Source account: {activeImport.sourceAccount.name} · Rows detected: {activeImport.rowCount}
                    </p>
                  </div>

                  {!!metadata.pdfParsers?.length && <p className="text-sm text-muted-foreground">
                    PDF parser · {metadata.pdfParsers.join(" / ")}
                  </p>}
                  {metadata.error ? (
                    <>
                      <p className="text-sm text-destructive">{metadata.error}</p>
                      {metadata.portfolioReport && <Link href={{ pathname: "/portfolio", query: { source: metadata.portfolioReport }, hash: "import" }}
                        className="text-sm text-primary underline">Open Portfolio import</Link>}
                      {metadata.sourceSkipped ? receipt : null}
                    </>
                  ) : activeImport.importStatus === "imported" ? (
                    <>{receipt}{rangeEditor}</>
                  ) : !metadata.previewRows || params.mapping === "1" ? (
                    <form action={applyImportMappingAction} className="grid gap-3 md:grid-cols-2">
                      <input name="importId" type="hidden" value={activeImport.id} />
                      <input name="coverageMonth" type="hidden" value={month} />
                      <input name="batchId" type="hidden" value={batchId ?? activeImport.batchId ?? ""} />
                      <ImportMappingFields assistant key={activeImport.id} headers={metadata.headers}
                        mapping={metadata.appliedMapping ?? savedMapping ?? metadata.detectedMapping}
                        spreadsheet={activeImport.fileType !== "pdf"} investment={activeImport.sourceAccount.type === "investment"} />
                      {activeImport.fileType !== "pdf" && (
                        <Link className="text-sm text-primary underline md:col-span-2"
                          href={{ pathname: `/accounts/${activeImport.sourceAccountId}/imports`, query: { sample: activeImport.id } }}>
                          Manage this account’s saved mapping
                        </Link>
                      )}
                      <Button className="md:col-span-2" type="submit">
                        Build preview
                      </Button>
                    </form>
                  ) : (
                    <div className="space-y-4">
                      {receipt}
                      {rangeEditor}
                      {activeImport.fileType !== "pdf" && (
                        <Link href={{ pathname: "/import", query: { importId: activeImport.id, mapping: "1", month, batch: batchId ?? activeImport.batchId ?? undefined }, hash: "import-workspace" }} className="inline-block text-sm text-primary underline">Change column mapping</Link>
                      )}

                      <form action={confirmImportAction} className="space-y-3 rounded-md border p-4">
                        <input name="importId" type="hidden" value={activeImport.id} />
                        <input name="coverageMonth" type="hidden" value={month} />
                        <input name="batchId" type="hidden" value={batchId ?? activeImport.batchId ?? ""} />
                        <input name="previewVersion" type="hidden" value={activeImport.updatedAt.toISOString()} />
                        {!!review?.categories.length && <details open className="space-y-2">
                          <summary className="cursor-pointer font-medium">Category suggestions ({review.categories.length})</summary>
                          {review.categories.map(hint => <label key={hint.index} className="block space-y-1 text-sm">
                            <span>{hint.date} · {hint.description}</span>
                            <Select name={`category-${hint.index}`} defaultValue="">
                              <option value="">Leave for later</option>
                              <option value={hint.suggestion.id}>{hint.suggestion.name} (suggested from {hint.count} confirmed)</option>
                              {review.options.filter(option => option.id !== hint.suggestion.id).map(option =>
                                <option key={option.id} value={option.id}>{option.name}</option>)}
                            </Select>
                          </label>)}
                        </details>}
                        {!!review?.refunds.length && <details open className="space-y-2">
                          <summary className="cursor-pointer font-medium">Possible refunds ({review.refunds.length})</summary>
                          {review.refunds.map(hint => <label key={hint.key} className="block space-y-1 text-sm">
                            <span>{hint.date} · {hint.credit} · ₹{hint.amount.toFixed(2)}</span>
                            <Select name={`refund-${hint.key?.slice(4)}`} defaultValue="">
                              <option value="">Keep current transaction type</option>
                              {hint.matches.map(match => <option key={match.key} value={match.key}>
                                Refund of {match.date} · {match.purchase} ({match.evidence})
                              </option>)}
                            </Select>
                            {hint.count > hint.matches.length && <span className="text-muted-foreground">
                              Showing {hint.matches.length} of {hint.count} matches
                            </span>}
                          </label>)}
                        </details>}
                        {params.reconcile && <p role="status" className="text-sm">The statement needs another review before it can be confirmed.</p>}
                        {ambiguous.map(({ index, candidates }) => <label key={index} className="block space-y-1 text-sm">
                          <span>{metadata.previewRows?.[index]?.rawDescription} · choose a ledger match or confirm a separate transaction</span>
                          <Select name={`match-${index}`} defaultValue="" required>
                            <option value="">Choose an outcome</option>
                            {candidates?.map((id) => <option key={id} value={id}>{metadata.reconciliation?.labels[id]} · {id.slice(-6)}</option>)}
                            <option value="new">Add as a separate transaction</option>
                          </Select>
                        </label>)}
                        {existingMatches > 0 && !activeImport.rangeStart && (
                          <label className="flex items-center gap-2 text-sm">
                            <input name="includeDuplicates" type="checkbox" />
                            Import matching rows anyway
                          </label>
                        )}
                        <Button type="submit" disabled={metadata.previewRows.length === 0}>
                          {existingMatches > 0 && existingMatches === metadata.previewRows.length ? "Confirm statement review" : "Confirm import"}
                        </Button>
                      </form>
                    </div>
                  )}
                </>
              ) : (
                <p className="text-sm text-muted-foreground">Upload a statement to start the import flow.</p>
              )}
            </CardContent>
          </Card>

          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Recent imports</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {recentImports.map((importRecord) => (
                  <Link className="block rounded-2xl border bg-card/80 p-4 text-sm" href={{ pathname: "/import", query: { importId: importRecord.id, month, batch: importRecord.batchId ?? undefined }, hash: "import-workspace" }} key={importRecord.id}>
                    <p className="font-medium">{importRecord.filename}</p>
                    <p className="mt-1 text-muted-foreground">
                      {importRecord.sourceAccount.name} · {importRecord.importStatus} · {importRecord.parsedTransactionCount} parsed
                    </p>
                  </Link>
                ))}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

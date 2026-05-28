import { applyImportMappingAction, confirmImportAction, uploadStatementAction } from "@/app/actions";
import { AppShell } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { parseImportMetadata } from "@/lib/finance/import";
import { getReferenceData } from "@/lib/finance/queries";
import { prisma } from "@/lib/prisma";

export default async function ImportPage({
  searchParams
}: {
  searchParams?: Promise<{ importId?: string }>;
}) {
  const params = (await searchParams) ?? {};
  const [{ accounts }, importTemplates, recentImports, activeImport] = await Promise.all([
    getReferenceData(),
    prisma.importTemplate.findMany({
      where: { active: true },
      orderBy: { createdAt: "desc" },
      take: 6
    }),
    prisma.statementImport.findMany({
      include: { sourceAccount: true },
      orderBy: { createdAt: "desc" },
      take: 8
    }),
    params.importId
      ? prisma.statementImport.findUnique({
          where: { id: params.importId },
          include: { sourceAccount: true }
        })
      : Promise.resolve(null)
  ]);

  const metadata = parseImportMetadata(activeImport?.rawMetadata ?? null);

  return (
    <AppShell pathname="/import">
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Statement upload</CardTitle>
            <CardDescription>Upload CSV or XLSX, map columns, preview the normalization, then import into the same transaction model used everywhere else.</CardDescription>
          </CardHeader>
          <CardContent>
            <form action={uploadStatementAction} className="grid gap-3 md:grid-cols-[1fr_1fr_auto]">
              <Select name="sourceAccountId">
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </Select>
              <Input accept=".csv,.xlsx,.xls" name="file" type="file" />
              <Button type="submit">Upload and inspect</Button>
            </form>
          </CardContent>
        </Card>

        <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
          <Card>
            <CardHeader>
              <CardTitle>Import workspace</CardTitle>
              <CardDescription>Starter templates are available, but every upload still goes through preview before it becomes real data.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {activeImport && metadata ? (
                <>
                  <div className="rounded-2xl border bg-white/80 p-4 text-sm">
                    <p className="font-medium">{activeImport.filename}</p>
                    <p className="mt-1 text-muted-foreground">
                      Source account: {activeImport.sourceAccount.name} · Rows detected: {activeImport.rowCount}
                    </p>
                  </div>

                  {!metadata.previewRows ? (
                    <form action={applyImportMappingAction} className="grid gap-3 md:grid-cols-2">
                      <input name="importId" type="hidden" value={activeImport.id} />
                      {["date", "description", "debit", "credit", "amount", "direction"].map((field) => (
                        <label className="space-y-2" key={field}>
                          <span className="text-sm font-medium capitalize">{field}</span>
                          <Select
                            defaultValue={(metadata.detectedMapping?.[field as keyof typeof metadata.detectedMapping] as string | undefined) ?? ""}
                            name={field}
                          >
                            <option value="">Not mapped</option>
                            {metadata.headers.map((header) => (
                              <option key={header} value={header}>
                                {header}
                              </option>
                            ))}
                          </Select>
                        </label>
                      ))}
                      <div className="md:col-span-2">
                        <Input name="saveTemplateName" placeholder="Optional: save this mapping as a new template" />
                      </div>
                      <Button className="md:col-span-2" type="submit">
                        Build preview
                      </Button>
                    </form>
                  ) : (
                    <div className="space-y-4">
                      <div className="grid gap-4 md:grid-cols-3">
                        <div className="rounded-2xl bg-secondary/60 p-4">
                          <p className="text-sm text-muted-foreground">Parsed rows</p>
                          <p className="mt-2 text-2xl font-semibold">{metadata.previewRows.length}</p>
                        </div>
                        <div className="rounded-2xl bg-secondary/60 p-4">
                          <p className="text-sm text-muted-foreground">Duplicates</p>
                          <p className="mt-2 text-2xl font-semibold">{metadata.previewRows.filter((row) => row.duplicate).length}</p>
                        </div>
                        <div className="rounded-2xl bg-secondary/60 p-4">
                          <p className="text-sm text-muted-foreground">Auto-categorized</p>
                          <p className="mt-2 text-2xl font-semibold">{metadata.previewRows.filter((row) => row.categoryId).length}</p>
                        </div>
                      </div>

                      <div className="overflow-hidden rounded-3xl border">
                        <table className="min-w-full divide-y divide-border text-sm">
                          <thead className="bg-secondary/50">
                            <tr>
                              <th className="px-4 py-3 text-left">Date</th>
                              <th className="px-4 py-3 text-left">Description</th>
                              <th className="px-4 py-3 text-left">Type</th>
                              <th className="px-4 py-3 text-left">Confidence</th>
                              <th className="px-4 py-3 text-right">Amount</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border bg-white/70">
                            {metadata.previewRows.slice(0, 25).map((row, index) => (
                              <tr key={`${row.normalizedDescription}-${index}`}>
                                <td className="px-4 py-3">{new Date(row.date).toLocaleDateString("en-IN")}</td>
                                <td className="px-4 py-3">
                                  <div>{row.rawDescription}</div>
                                  {row.duplicate ? <p className="text-xs text-destructive">Potential duplicate</p> : null}
                                </td>
                                <td className="px-4 py-3 capitalize">{row.type}</td>
                                <td className="px-4 py-3">{row.confidence}</td>
                                <td className="px-4 py-3 text-right">{row.amount.toFixed(2)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      <form action={confirmImportAction} className="flex flex-wrap items-center gap-3">
                        <input name="importId" type="hidden" value={activeImport.id} />
                        <label className="flex items-center gap-2 rounded-2xl border bg-background px-4 py-2 text-sm">
                          <input name="includeDuplicates" type="checkbox" />
                          Import duplicates too
                        </label>
                        <Button type="submit">Confirm import</Button>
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
                <CardTitle>Starter templates</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {importTemplates.map((template) => (
                  <div className="rounded-2xl border bg-white/80 p-4 text-sm" key={template.id}>
                    <p className="font-medium">{template.name}</p>
                    <p className="mt-1 text-muted-foreground">{template.sourceAccountId ? "Account-specific" : "Generic"} mapping template</p>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Recent imports</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {recentImports.map((importRecord) => (
                  <a className="block rounded-2xl border bg-white/80 p-4 text-sm" href={`/import?importId=${importRecord.id}`} key={importRecord.id}>
                    <p className="font-medium">{importRecord.filename}</p>
                    <p className="mt-1 text-muted-foreground">
                      {importRecord.sourceAccount.name} · {importRecord.importStatus} · {importRecord.parsedTransactionCount} parsed
                    </p>
                  </a>
                ))}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

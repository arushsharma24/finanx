import Link from "next/link";
import { notFound } from "next/navigation";

import { AccountMappingEditor } from "@/components/finance/account-mapping-editor";
import { AppShell } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { getAccountImportMapping } from "@/lib/finance/account-import-mapping";
import { detectColumnMapping, parseImportMetadata } from "@/lib/finance/import";
import { prisma } from "@/lib/prisma";
import { formatDateLabel } from "@/lib/utils";

export default async function AccountImportsPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ sample?: string }>;
}) {
  const [{ id }, { sample: requestedSample }] = await Promise.all([params, searchParams]);
  const [account, lastImport, recentSamples, requested] = await Promise.all([
    prisma.account.findUnique({ where: { id }, select: { name: true, active: true, type: true } }),
    prisma.statementImport.findFirst({
      where: { sourceAccountId: id, importStatus: "imported" },
      orderBy: [{ importedAt: "desc" }, { createdAt: "desc" }],
      select: { id: true, fileType: true, filename: true, importedAt: true }
    }),
    prisma.statementImport.findMany({
      where: { sourceAccountId: id, fileType: { in: ["csv", "xlsx"] }, rowCount: { gt: 0 } },
      orderBy: { createdAt: "desc" },
      take: 12,
      select: { id: true, fileType: true, filename: true, createdAt: true }
    }),
    requestedSample ? prisma.statementImport.findFirst({
      where: { id: requestedSample, sourceAccountId: id, fileType: { in: ["csv", "xlsx"] }, rowCount: { gt: 0 } },
      select: { id: true, fileType: true, filename: true, createdAt: true }
    }) : null
  ]);
  if (!account) notFound();
  const samples = requested && !recentSamples.some((sample) => sample.id === requested.id)
    ? [requested, ...recentSamples] : recentSamples;
  const sample = requested ?? samples.find((item) => item.id === lastImport?.id) ?? samples[0];
  const record = sample ? await prisma.statementImport.findUnique({
    where: { id: sample.id }, select: { rawMetadata: true }
  }) : null;
  const metadata = parseImportMetadata(record?.rawMetadata ?? null);
  const saved = sample && metadata ? await getAccountImportMapping(id, sample.fileType, metadata.headers) : undefined;

  return (
    <AppShell pathname="/accounts">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link className="text-sm underline" href="/accounts">Back to accounts</Link>
          {account.active && <Link className="text-sm underline" href={{ pathname: "/import", query: { account: id } }}>Upload a statement for this account</Link>}
        </div>
        <h1 className="text-2xl font-extrabold">{account.name} statement imports</h1>
        <Card>
          <CardHeader><CardTitle>Last successful import</CardTitle></CardHeader>
          <CardContent className="text-sm">
            {lastImport ? (
              <p>
                {lastImport.fileType.toUpperCase()}{lastImport.importedAt ? ` · ${formatDateLabel(lastImport.importedAt)} · ` : " · "}
                <Link className="underline" href={{ pathname: "/import", query: { importId: lastImport.id } }}>{lastImport.filename}</Link>
              </p>
            ) : <p>No confirmed imports yet.</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Statement mapping</CardTitle>
            <CardDescription>Test how a CSV or Excel statement reads using a previous upload. Saved mappings apply to matching columns on this account. Tests leave the ledger untouched.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {sample ? (
              <>
                <form action={`/accounts/${id}/imports`} className="flex flex-wrap items-end gap-2">
                  <label className="min-w-0 flex-1 space-y-2">
                    <span className="text-sm font-medium">Sample statement</span>
                    <Select name="sample" defaultValue={sample.id}>
                      {samples.map((item) => <option key={item.id} value={item.id}>{item.filename} · {formatDateLabel(item.createdAt)}</option>)}
                    </Select>
                  </label>
                  <Button type="submit" variant="secondary">Load sample</Button>
                </form>
                {metadata?.rows.length && !metadata.error ? (
                  <AccountMappingEditor key={sample.id} accountId={id} sampleId={sample.id} investment={account.type === "investment"}
                    headers={metadata.headers} mapping={saved ?? metadata.appliedMapping ?? metadata.detectedMapping ?? detectColumnMapping(metadata.headers)} />
                ) : <p className="text-sm">This sample has no readable rows. Choose another statement.</p>}
              </>
            ) : <p className="text-sm">Upload a CSV or Excel statement for this account to use as a sample. PDFs use their bank’s built-in parser.</p>}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}

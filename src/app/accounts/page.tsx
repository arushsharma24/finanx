import { AccountType, type Account } from "@prisma/client";
import Link from "next/link";

import { createAccountAction, updateAccountAction } from "@/app/actions";
import { AppShell } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { headlineMetrics } from "@/lib/finance/contributions";
import { accountCoverageRoles } from "@/lib/finance/import-coverage";
import { prisma } from "@/lib/prisma";
import { formatDateLabel, toTitleCase } from "@/lib/utils";

function AccountForm({ account }: { account?: Account }) {
  return (
    <form action={account ? updateAccountAction : createAccountAction} className="grid gap-x-4 gap-y-3 md:grid-cols-2">
      {account && <input name="id" type="hidden" value={account.id} />}
      <label className="space-y-1 text-sm font-medium">
        <span>Account name</span>
        <Input defaultValue={account?.name} name="name" required />
      </label>
      <label className="space-y-1 text-sm font-medium">
        <span>Account type</span>
        <Select defaultValue={account?.type ?? AccountType.bank_account} name="type">
          {Object.values(AccountType).map((type) => <option key={type} value={type}>{toTitleCase(type)}</option>)}
        </Select>
      </label>
      <label className="space-y-1 text-sm font-medium">
        <span>Institution</span>
        <Input defaultValue={account?.institution ?? ""} name="institution" />
      </label>
      <label className="space-y-1 text-sm font-medium">
        <span>Last four digits</span>
        <Input defaultValue={account?.last4 ?? ""} inputMode="numeric" maxLength={4} name="last4" pattern="[0-9]{4}" />
      </label>
      <label className="space-y-1 text-sm font-medium md:col-span-2">
        <span>Notes</span>
        <Textarea defaultValue={account?.notes ?? ""} name="notes" />
      </label>
      <fieldset className="space-y-3 rounded-md border p-3 md:col-span-2">
        <legend className="px-1 text-sm font-medium">Monthly coverage</legend>
        <label className="block space-y-1 text-sm font-medium">
          <span>Coverage roles</span>
          <Select name="coverageMode" defaultValue={account?.coverageRoles == null ? "default" : "custom"}>
            <option value="default">Use account type defaults</option>
            <option value="custom">Use selected roles</option>
          </Select>
        </label>
        <div className="flex flex-wrap gap-4 text-sm">
          {headlineMetrics.map((metric) => (
            <label key={metric} className="flex items-center gap-2">
              <input type="checkbox" name="coverageRole" value={metric}
                defaultChecked={accountCoverageRoles(account ?? { type: AccountType.bank_account, coverageRoles: null }).includes(metric)} />
              {toTitleCase(metric)}
            </label>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm font-medium">First tracked month
            <Input type="month" name="trackedFromMonth" defaultValue={account?.trackedFromMonth ?? ""} />
          </label>
          <label className="space-y-1 text-sm font-medium">Last tracked month
            <Input type="month" name="trackedThroughMonth" defaultValue={account?.trackedThroughMonth ?? ""} />
          </label>
        </div>
        <p className="text-xs text-muted-foreground">A blank start uses the first evidence or account creation. Leave the end blank for an open account.</p>
      </fieldset>
      <Button className="justify-self-start" type="submit">{account ? "Save changes" : "Create account"}</Button>
    </form>
  );
}

export default async function AccountsPage({ searchParams }: { searchParams?: Promise<{ error?: string }> }) {
  const [accounts, params] = await Promise.all([
    prisma.account.findMany({
      orderBy: [{ active: "desc" }, { name: "asc" }],
      include: {
        statementImports: {
          where: { importStatus: "imported" },
          orderBy: [{ importedAt: "desc" }, { createdAt: "desc" }],
          take: 1,
          select: { fileType: true, importedAt: true }
        }
      }
    }),
    searchParams
  ]);

  return (
    <AppShell pathname="/accounts">
      <div className="space-y-6">
        {params?.error === "metadata" && <p role="alert" className="text-sm text-destructive">Enter a name, a valid account type, and either four digits or a blank value.</p>}
        {params?.error === "tracking" && <p role="alert" className="text-sm text-destructive">Enter valid tracking months with the first month before or equal to the last.</p>}
        <Card>
          <CardHeader><CardTitle>Create account</CardTitle></CardHeader>
          <CardContent><AccountForm /></CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Accounts</CardTitle></CardHeader>
          <CardContent className="divide-y">
            {accounts.map((account) => {
              const lastImport = account.statementImports[0];
              return (
                <div className="space-y-2 py-3" key={account.id}>
                  <details>
                    <summary className="cursor-pointer rounded-sm font-semibold focus-visible:outline-primary">
                      {account.name}
                      <span className="ml-2 text-sm font-normal text-muted-foreground">
                        {[toTitleCase(account.type), account.institution, account.last4 && "••" + account.last4, !account.active && "Inactive"].filter(Boolean).join(" · ")}
                      </span>
                      <span className="ml-3 text-sm font-medium text-primary">Edit</span>
                    </summary>
                    <div className="py-4"><AccountForm account={account} /></div>
                  </details>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                    <span className="text-muted-foreground">{lastImport
                      ? `Last import · ${lastImport.fileType.toUpperCase()}${lastImport.importedAt ? ` · ${formatDateLabel(lastImport.importedAt)}` : ""}`
                      : "No confirmed imports yet"}</span>
                    <Link className="text-primary underline" href={`/accounts/${account.id}/imports`}>Statement mapping</Link>
                  </div>
                </div>
              );
            })}
            {accounts.length === 0 && <p className="text-sm text-muted-foreground">No accounts yet.</p>}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}

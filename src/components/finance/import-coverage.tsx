import Link from "next/link";

import { reviewCleanCoverage, updateImportReview } from "@/app/import/coverage-actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { MonthPicker } from "@/components/finance/month-picker";
import { resolveImportMonth, getImportCoverage } from "@/lib/finance/import-coverage";
import { getMonthOptions } from "@/lib/finance/queries";
import { createMonthPeriod } from "@/lib/finance/period";

const statusLabels = {
  missing: "Missing",
  unreviewed: "Imported · review needed",
  reviewed: "Coverage reviewed",
  no_activity: "No activity confirmed"
};

export async function ImportCoverage({ requestedMonth }: { requestedMonth?: string }) {
  const { selected, current } = resolveImportMonth(requestedMonth);
  const inProgress = selected === current;
  const [accounts, monthOptions] = await Promise.all([getImportCoverage(selected), getMonthOptions({ selected, current })]);
  const missing = accounts.filter((account) => account.status === "missing");
  const ready = accounts.filter((account) => account.batchReady);
  const reviewCount = accounts.filter((account) => account.status === "reviewed" || account.status === "no_activity").length;

  return (
    <Card>
      <CardHeader className="gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <CardTitle>Monthly import coverage</CardTitle>
          <CardDescription>Check each bank, card, and investment account for the selected calendar month.</CardDescription>
        </div>
        <MonthPicker month={selected} options={monthOptions} />
      </CardHeader>
      <CardContent className="space-y-4">
        {accounts.length === 0 ? (
          <Link href="/accounts" className="text-sm underline">Add an account to start tracking coverage.</Link>
        ) : (
          <>
            <p className="text-sm font-medium">{createMonthPeriod(selected).label}{inProgress ? " (in progress)" : ""} · {reviewCount} of {accounts.length} accounts checked</p>
            <p className="text-sm text-muted-foreground">Statement dates establish coverage. Transaction dates determine the month each entry affects.</p>
            {missing.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span>Upload missing statements</span>
                {missing.map(({ id, name }) => (
                  <Link key={id} className="rounded-md border px-3 py-1.5 font-medium text-primary hover:bg-secondary"
                    href={{ pathname: "/import", query: { month: selected, account: id }, hash: "upload" }}>
                    {name}
                  </Link>
                ))}
              </div>
            )}
            {!inProgress && ready.length > 0 && <form action={reviewCleanCoverage} className="space-y-2">
              <input type="hidden" name="month" value={selected} />
              <p className="text-sm">Full statement ranges with no skipped rows or ledger discrepancies · {ready.map(({ name }) => name).join(", ")}</p>
              <Button type="submit">Mark {ready.length} clean {ready.length === 1 ? "account" : "accounts"} reviewed</Button>
            </form>}
            <ul className="grid gap-3 xl:grid-cols-2">
              {accounts.map((account) => {
                const checked = account.status === "reviewed" || account.status === "no_activity";
                return (
                  <li id={"coverage-" + account.id} className="scroll-mt-4 space-y-3 rounded-2xl border p-4" key={account.id}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-medium">{account.name}</p>
                        <p className="text-xs text-muted-foreground">{account.type === "credit_card" ? "Credit card" : account.type === "investment" ? "Investment account" : "Bank account"}</p>
                      </div>
                      <p className={"rounded-full bg-secondary px-3 py-1 text-xs font-medium" + (account.status === "missing" ? " text-destructive" : "")}>{inProgress && account.status === "missing" ? "Awaiting statement" : statusLabels[account.status]}</p>
                    </div>
                    {account.files.length ? (
                      <ul className="space-y-1 text-sm">
                        {account.files.map((file) => (
                          <li className="break-words" key={file.id}>
                            <Link className="underline" href={{ pathname: "/import", query: { importId: file.id, month: selected } }}>{file.filename}</Link>
                            <span className="text-muted-foreground"> · {file.rangeStart && file.rangeEnd ? `${file.rangeStart} to ${file.rangeEnd}` : "Statement range unavailable"} · {file._count.transactions} added in month</span>
                            {file.ambiguous > 0 && <span className="text-muted-foreground"> · {file.ambiguous} ambiguous</span>}
                            {file.ledgerOnly > 0 && <span className="text-muted-foreground"> · {file.ledgerOnly} ledger-only in file range</span>}
                            {file.errorCount > 0 ? <span className="text-destructive"> · {file.errorCount} skipped in this file</span> : null}
                          </li>
                        ))}
                      </ul>
                    ) : <p className="text-sm text-muted-foreground">No confirmed statement evidence in this month.</p>}
                    {account.files.length > 0 && account.gaps.length > 0 && <p className="text-sm text-muted-foreground">
                      Dates without clean coverage · {account.gaps.map(({ start, end }) => start === end ? start : `${start} to ${end}`).join(", ")}
                    </p>}
                    {(!inProgress || checked || account.files.length > 0) && <form action={updateImportReview}>
                      <input type="hidden" name="accountId" value={account.id} />
                      <input type="hidden" name="month" value={selected} />
                      <Button type="submit" size="sm" variant="outline" disabled={!checked && account.files.length > 0 && !account.canReview} name="decision" value={checked ? "clear" : account.files.length ? "review" : "no_activity"}>
                        {checked ? "Reopen review" : account.files.length ? "Mark coverage reviewed" : "Confirm no activity"}
                      </Button>
                    </form>}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
  );
}

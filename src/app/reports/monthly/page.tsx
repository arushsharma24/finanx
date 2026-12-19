import Link from "next/link";

import { CategoryExpectations } from "@/components/finance/category-expectations";
import { SpendingPatterns } from "@/components/finance/spending-patterns";
import { getSpendingPatterns } from "@/lib/finance/spending-history";
import { MonthPicker } from "@/components/finance/month-picker";
import { AppShell } from "@/components/layout/app-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getLargestTransactions, getMonthOptions, getPeriodFinanceSnapshot } from "@/lib/finance/queries";
import { getDashboardData, summarizeDashboard } from "@/lib/finance/dashboard";
import { resolveImportMonth } from "@/lib/finance/import-coverage";
import { formatCurrency, toTitleCase } from "@/lib/utils";

export default async function MonthlyReportPage({
  searchParams
}: {
  searchParams?: Promise<{ month?: string }>;
}) {
  const params = (await searchParams) ?? {};
  const { selected: month, current } = resolveImportMonth(params.month);
  const [{ input, rows }, largestTransactions, monthOptions] = await Promise.all([
    getDashboardData([month]),
    getLargestTransactions(month),
    getMonthOptions({ selected: month, current })
  ]);
  const snapshot = await getPeriodFinanceSnapshot(month, input);
  const totals = summarizeDashboard(rows);
  const patterns = await getSpendingPatterns(rows[0], snapshot.categories.map(({ id }) => id));

  return (
    <AppShell pathname="/reports/monthly">
      <div className="space-y-6">
        <Card>
          <CardHeader className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <CardTitle>Monthly report</CardTitle>
              <CardDescription>{snapshot.period.label}</CardDescription>
            </div>
            <MonthPicker month={month} options={monthOptions} />
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-3 xl:grid-cols-4">
            {(["earned", "spent", "invested"] as const).map((metric) => (
              <div className="rounded-2xl bg-secondary/60 p-4" key={metric}>
                <p className="text-sm text-muted-foreground">{toTitleCase(metric)} <span className="ml-2 text-xs">{totals.states[metric].state}</span></p>
                <Link className="mt-2 block text-xl font-semibold tabular-nums underline underline-offset-4"
                  href={{ pathname: "/transactions", query: { month, metric } }}>
                  {totals[metric] === null ? "—" : formatCurrency(totals[metric])}
                </Link>
              </div>
            ))}
            {[
              ["Card spend", snapshot.summary.creditCardSpend],
              ["Other spend", snapshot.summary.upiBankSpend],
              ["Source reconciliation", snapshot.summary.sourceReconciliation],
              ["Net split settlements received", snapshot.summary.splitSettlementTotal],
              ["Reimbursements", snapshot.summary.reimbursementTotal],
              ["Investment withdrawals", snapshot.summary.investmentWithdrawals],
              ["Unallocated for the month", snapshot.summary.leftover]
            ].filter(([label, value]) => label !== "Source reconciliation" || value !== 0).map(([label, value]) => (
              <div className="rounded-2xl bg-secondary/60 p-4" key={label}>
                <p className="text-sm text-muted-foreground">{label}</p>
                <p className="mt-2 text-xl font-semibold tabular-nums">{formatCurrency(Number(value) || 0)}</p>
              </div>
            ))}
          </CardContent>
        </Card>

        <SpendingPatterns patterns={patterns} month={month} hasSpend={totals.spent !== null} editable={false} />
        <div className="grid gap-6 xl:grid-cols-[0.9fr_1.1fr]">
          <Card>
            <CardHeader>
              <CardTitle>Highlights</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {snapshot.insights.map((insight) => (
                <div className="rounded-2xl border bg-card/80 p-4" key={insight.id}>
                  <p className="font-medium">{insight.title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{insight.detail}</p>
                </div>
              ))}
            </CardContent>
          </Card>

          <CategoryExpectations rows={snapshot.categorySpend} benchmarks={patterns.categoryBenchmarks} hasSpend={totals.spent !== null} showAll />
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Top transactions</CardTitle>
          </CardHeader>
          <CardContent className="overflow-hidden">
            <table className="min-w-full divide-y divide-border text-sm">
              <thead className="bg-secondary/50">
                <tr>
                  <th className="px-4 py-3 text-left">Date</th>
                  <th className="px-4 py-3 text-left">Description</th>
                  <th className="px-4 py-3 text-left">Type</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-card/70">
                {largestTransactions.map((transaction) => (
                  <tr key={transaction.id}>
                    <td className="px-4 py-3">{new Date(transaction.date).toLocaleDateString("en-IN", { timeZone: "UTC" })}</td>
                    <td className="px-4 py-3">{transaction.displayName ?? transaction.rawDescription}</td>
                    <td className="px-4 py-3 capitalize">{transaction.type}</td>
                    <td className="px-4 py-3 text-right">{formatCurrency(Number(transaction.amount))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}

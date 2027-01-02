import Link from "next/link";

import { LargestTransactions } from "@/components/finance/largest-transactions";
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
  const patterns = await getSpendingPatterns(rows[0], snapshot.categories);

  return (
    <AppShell pathname="/reports/monthly">
      <div className="space-y-4 sm:space-y-6">
        <Card>
          <CardHeader className="flex flex-col gap-3 p-4 sm:p-6 md:flex-row md:items-end md:justify-between">
            <div>
              <CardTitle>Monthly report</CardTitle>
              <CardDescription>{snapshot.period.label}</CardDescription>
            </div>
            <MonthPicker month={month} options={monthOptions} />
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-2 px-4 pb-4 sm:gap-4 sm:px-6 sm:pb-6 md:grid-cols-3 xl:grid-cols-4">
            {(["earned", "spent", "invested"] as const).map((metric) => (
              <div className="min-w-0 rounded-lg bg-secondary/60 p-3 sm:p-4" key={metric}>
                <p className="text-sm text-muted-foreground">{toTitleCase(metric)} <span className="ml-2 text-xs">{totals.states[metric].state}</span></p>
                <Link className="mt-2 block break-words text-base font-semibold tabular-nums sm:text-xl underline underline-offset-4"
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
              <div className="min-w-0 rounded-lg bg-secondary/60 p-3 sm:p-4" key={label}>
                <p className="text-sm text-muted-foreground">{label}</p>
                <p className="mt-2 break-words text-base font-semibold tabular-nums sm:text-xl">{formatCurrency(Number(value) || 0)}</p>
              </div>
            ))}
          </CardContent>
        </Card>

        <SpendingPatterns patterns={patterns} month={month} hasSpend={totals.spent !== null} editable={false} />
        <div className="grid grid-cols-1 gap-4 sm:gap-6 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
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

        <LargestTransactions transactions={largestTransactions} />
      </div>
    </AppShell>
  );
}

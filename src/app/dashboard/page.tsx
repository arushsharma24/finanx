import { DashboardCharts } from "@/components/finance/dashboard-charts";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  getDashboardTrend,
  getLargestTransactions,
  getMonthOptions,
  getPeriodFinanceSnapshot,
  getTopMerchants
} from "@/lib/finance";
import { formatCurrency, formatPercentage } from "@/lib/utils";

export default async function DashboardPage({
  searchParams
}: {
  searchParams?: Promise<{ month?: string }>;
}) {
  const params = (await searchParams) ?? {};
  const month = params.month ?? "2026-04";
  const [snapshot, monthOptions, trend, topMerchants, largestTransactions] = await Promise.all([
    getPeriodFinanceSnapshot(month),
    getMonthOptions(),
    getDashboardTrend(),
    getTopMerchants(month),
    getLargestTransactions(month)
  ]);

  const overviewCards = [
    { label: "Income", value: formatCurrency(snapshot.summary.incomeTotal) },
    { label: "Expenses", value: formatCurrency(snapshot.summary.expenseTotal) },
    { label: "Investments", value: formatCurrency(snapshot.summary.investmentTotal) },
    { label: "Leftover", value: formatCurrency(snapshot.summary.leftover) },
    { label: "Savings rate", value: formatPercentage(snapshot.summary.savingsRate) },
    { label: "Credit card spend", value: formatCurrency(snapshot.summary.creditCardSpend) },
    { label: "UPI / bank / cash spend", value: formatCurrency(snapshot.summary.upiBankSpend) },
    { label: "Shared adjustment", value: formatCurrency(snapshot.summary.sharedAdjustmentTotal) }
  ];

  return (
    <AppShell pathname="/dashboard">
      <div className="space-y-6">
        <Card>
          <CardHeader className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <CardTitle>{snapshot.period.label}</CardTitle>
              <CardDescription>Monthly cockpit with expenses, investments, transfers, and shared adjustments separated clearly.</CardDescription>
            </div>
            <form className="flex gap-3" method="get">
              <select className="rounded-2xl border bg-background px-4 py-2 text-sm" defaultValue={month} name="month">
                {monthOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <button className="rounded-2xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground" type="submit">
                View month
              </button>
            </form>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {overviewCards.map((card) => (
              <div className="rounded-3xl bg-secondary/60 p-4" key={card.label}>
                <p className="text-sm text-muted-foreground">{card.label}</p>
                <p className="mt-2 text-2xl font-semibold">{card.value}</p>
              </div>
            ))}
          </CardContent>
        </Card>

        <DashboardCharts
          categorySpend={snapshot.categorySpend}
          expectedVsActual={snapshot.expectedVsActual}
          topMerchants={topMerchants}
          trend={trend}
        />

        <div className="grid gap-6 xl:grid-cols-[0.8fr_1.2fr]">
          <Card>
            <CardHeader>
              <CardTitle>Insights</CardTitle>
              <CardDescription>Deterministic signals, no LLM guesswork.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {snapshot.insights.map((insight) => (
                <div className="rounded-2xl border bg-white/80 p-4" key={insight.id}>
                  <div className="flex items-center gap-2">
                    <Badge>{insight.title}</Badge>
                  </div>
                  <p className="mt-2 text-sm text-muted-foreground">{insight.detail}</p>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Largest transactions</CardTitle>
              <CardDescription>Big one-time moves remain visible rather than hidden inside averages.</CardDescription>
            </CardHeader>
            <CardContent className="overflow-hidden">
              <table className="min-w-full divide-y divide-border text-sm">
                <thead className="bg-secondary/50">
                  <tr>
                    <th className="px-4 py-3 text-left">Date</th>
                    <th className="px-4 py-3 text-left">Description</th>
                    <th className="px-4 py-3 text-left">Category</th>
                    <th className="px-4 py-3 text-left">Type</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border bg-white/70">
                  {largestTransactions.map((transaction) => (
                    <tr key={transaction.id}>
                      <td className="px-4 py-3">{new Date(transaction.date).toLocaleDateString("en-IN")}</td>
                      <td className="px-4 py-3">{transaction.rawDescription}</td>
                      <td className="px-4 py-3">{transaction.category?.name ?? "Uncategorized"}</td>
                      <td className="px-4 py-3 capitalize">{transaction.type}</td>
                      <td className="px-4 py-3 text-right">{formatCurrency(Number(transaction.amount))}</td>
                    </tr>
                  ))}
                  {largestTransactions.length === 0 ? (
                    <tr>
                      <td className="px-4 py-8 text-center text-muted-foreground" colSpan={5}>
                        Seeded month adjustments are loaded; large transaction rows will appear as you add or import detailed transactions.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}

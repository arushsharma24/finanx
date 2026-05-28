import { AppShell } from "@/components/layout/app-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getLargestTransactions, getMonthOptions, getPeriodFinanceSnapshot } from "@/lib/finance/queries";
import { formatCurrency, formatPercentage } from "@/lib/utils";

export default async function MonthlyReportPage({
  searchParams
}: {
  searchParams?: Promise<{ month?: string }>;
}) {
  const params = (await searchParams) ?? {};
  const month = params.month ?? "2026-04";
  const [snapshot, monthOptions, largestTransactions] = await Promise.all([
    getPeriodFinanceSnapshot(month),
    getMonthOptions(),
    getLargestTransactions(month)
  ]);

  return (
    <AppShell pathname="/reports/monthly">
      <div className="space-y-6">
        <Card>
          <CardHeader className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <CardTitle>Monthly report</CardTitle>
              <CardDescription>{snapshot.period.label}</CardDescription>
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
                Load report
              </button>
            </form>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-3 xl:grid-cols-5">
            <div className="rounded-2xl bg-secondary/60 p-4">
              <p className="text-sm text-muted-foreground">Income</p>
              <p className="mt-2 text-xl font-semibold">{formatCurrency(snapshot.summary.incomeTotal)}</p>
            </div>
            <div className="rounded-2xl bg-secondary/60 p-4">
              <p className="text-sm text-muted-foreground">Expenses</p>
              <p className="mt-2 text-xl font-semibold">{formatCurrency(snapshot.summary.expenseTotal)}</p>
            </div>
            <div className="rounded-2xl bg-secondary/60 p-4">
              <p className="text-sm text-muted-foreground">Investments</p>
              <p className="mt-2 text-xl font-semibold">{formatCurrency(snapshot.summary.investmentTotal)}</p>
            </div>
            <div className="rounded-2xl bg-secondary/60 p-4">
              <p className="text-sm text-muted-foreground">Leftover</p>
              <p className="mt-2 text-xl font-semibold">{formatCurrency(snapshot.summary.leftover)}</p>
            </div>
            <div className="rounded-2xl bg-secondary/60 p-4">
              <p className="text-sm text-muted-foreground">Savings rate</p>
              <p className="mt-2 text-xl font-semibold">{formatPercentage(snapshot.summary.savingsRate)}</p>
            </div>
          </CardContent>
        </Card>

        <div className="grid gap-6 xl:grid-cols-[0.9fr_1.1fr]">
          <Card>
            <CardHeader>
              <CardTitle>Highlights</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {snapshot.insights.map((insight) => (
                <div className="rounded-2xl border bg-white/80 p-4" key={insight.id}>
                  <p className="font-medium">{insight.title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{insight.detail}</p>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Category breakdown</CardTitle>
            </CardHeader>
            <CardContent className="overflow-hidden">
              <table className="min-w-full divide-y divide-border text-sm">
                <thead className="bg-secondary/50">
                  <tr>
                    <th className="px-4 py-3 text-left">Category</th>
                    <th className="px-4 py-3 text-right">Actual</th>
                    <th className="px-4 py-3 text-right">Expected</th>
                    <th className="px-4 py-3 text-right">Difference</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border bg-white/70">
                  {snapshot.expectedVsActual.map((row) => (
                    <tr key={row.categoryId}>
                      <td className="px-4 py-3">{row.categoryName}</td>
                      <td className="px-4 py-3 text-right">{formatCurrency(row.amount)}</td>
                      <td className="px-4 py-3 text-right">{formatCurrency(row.expectedAmount)}</td>
                      <td className="px-4 py-3 text-right">{formatCurrency(row.difference)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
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
              <tbody className="divide-y divide-border bg-white/70">
                {largestTransactions.map((transaction) => (
                  <tr key={transaction.id}>
                    <td className="px-4 py-3">{new Date(transaction.date).toLocaleDateString("en-IN")}</td>
                    <td className="px-4 py-3">{transaction.rawDescription}</td>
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

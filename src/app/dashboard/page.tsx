import Link from "next/link";

import { CashFlowChart } from "@/components/finance/cash-flow-chart";
import { DashboardCharts } from "@/components/finance/dashboard-charts";
import { MonthlyChanges } from "@/components/finance/month-comparison";
import { RankedBreakdown } from "@/components/finance/ranked-breakdown";
import { contributionGroup, previousMonth, rankedGroups } from "@/lib/finance/month-comparison";
import { SpendingBreakdown } from "@/components/finance/spending-breakdown";
import { CategoryExpectations } from "@/components/finance/category-expectations";
import { SpendingPatterns } from "@/components/finance/spending-patterns";
import { getSpendingPatterns } from "@/lib/finance/spending-history";
import { MonthPicker } from "@/components/finance/month-picker";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { categoryLabel } from "@/lib/finance/category-paths";
import { dashboardMetrics, dashboardMonths, getDashboardData, summarizeDashboard, type DashboardMonth } from "@/lib/finance/dashboard";
import { resolveImportMonth } from "@/lib/finance/import-coverage";
import { createMonthPeriod } from "@/lib/finance/period";
import { getLargestTransactions, getMonthOptions, getPeriodFinanceSnapshot, getTopMerchants } from "@/lib/finance/queries";
import { cn, formatCurrency } from "@/lib/utils";

const views = [
  { key: "history", label: "5 years" },
  { key: "year", label: "Year" },
  { key: "month", label: "Month" }
] as const;

const metricDetails = {
  earned: "Income excluding reimbursements",
  spent: "Personal spending after refunds and split settlements",
  invested: "Contributions less investment withdrawals"
};

function periodLink(view: (typeof views)[number]["key"], month: string) {
  return { pathname: "/dashboard" as const, query: { view, month } };
}

function RecordedAmount({ value }: { value: number | null }) {
  return (
    <span className="tabular-nums">
      {value === null ? <span aria-label="No records">—</span> : formatCurrency(value)}
    </span>
  );
}

export default async function DashboardPage({
  searchParams
}: {
  searchParams?: Promise<{ view?: string; month?: string; compare?: string; spendGroup?: string }>;
}) {
  const params = (await searchParams) ?? {};
  const { current, selected: month } = resolveImportMonth(typeof params.month === "string" ? params.month : undefined);
  const view = views.find(({ key }) => key === params.view)?.key ?? "month";
  const months = dashboardMonths(view, month, current);
  const basis = params.compare === "same" ? "same" : "recorded";
  const compare = view === "month" && params.compare !== "off" && month > "1000-01";
  const priorMonth = compare ? previousMonth(month) : null;
  const data = await getDashboardData(priorMonth ? [priorMonth, ...months] : months);
  const rows = priorMonth ? data.rows.slice(1) : data.rows;
  const monthRow = rows[0];
  const priorRow = priorMonth ? data.rows[0] : null;
  const totals = summarizeDashboard(rows);
  const unassigned = rows.reduce((count, monthRow) => count + monthRow.contributions.filter((row) =>
    row.metric === "invested" && row.source === "transaction" && row.paise !== 0 &&
    contributionGroup(row, "invested", "default") === "Unassigned"
  ).length, 0);
  const groups = new Map<string, DashboardMonth[]>();
  for (const row of rows) {
    const key = view === "history" ? row.month.slice(0, 4) : row.month;
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  const breakdown = Array.from(groups, ([key, group]) => ({
    ...summarizeDashboard(group),
    key,
    label: view === "history" ? key : createMonthPeriod(key).label.split(" ")[0],
    href: view === "history" ? periodLink("year", key === current.slice(0, 4) ? current : key + "-12") : periodLink("month", key)
  }));

  const year = Number(month.slice(0, 4));
  const currentYear = Number(current.slice(0, 4));
  const title = view === "month" ? createMonthPeriod(month).label
    : view === "year" ? year.toString() : `${year - 4}–${year}`;
  const firstUnreviewed = rows.findLast((row) => row.month < current && dashboardMetrics.some(({ key }) => row.metrics[key].state !== "Reviewed"));
  const coverageMonth = view === "month" ? month : firstUnreviewed?.month ?? month;
  const [snapshot, largestTransactions, monthOptions] = view === "month" ? await Promise.all([
    getPeriodFinanceSnapshot(month, data.byMonth.get(month)), getLargestTransactions(month), getMonthOptions({ selected: month, current })
  ]) : [null, [], []];

  const pending = monthRow.sources.filter((source) => source.tracked && source.roles.length &&
    (source.status === "missing" || source.status === "unreviewed"));
  const spendGroup = params.spendGroup === "merchant" || params.spendGroup === "account" ? params.spendGroup : "default";
  const patterns = snapshot ? await getSpendingPatterns(monthRow, snapshot.categories) : null;

  return (
    <AppShell pathname="/dashboard">
      <div className="space-y-6">
        <Card>
          <CardHeader className="gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <CardTitle className="text-2xl font-extrabold sm:text-3xl">{title}</CardTitle>
              {view === "month" && month === current && <CardDescription>In progress</CardDescription>}
              {view !== "month" && year === currentYear && <CardDescription>Through {createMonthPeriod(current).label}</CardDescription>}
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <nav aria-label="Dashboard period" className="flex flex-wrap gap-1 rounded-lg bg-secondary p-1">
                {views.map(({ key, label }) => (
                  <Link key={key} href={periodLink(key, month)} aria-current={key === view ? "page" : undefined}
                    className={cn("rounded-md px-3 py-2 text-sm font-medium", key === view ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                    {label}
                  </Link>
                ))}
              </nav>
              {view === "month" ? <>
                <MonthPicker month={month} options={monthOptions} />
                <nav aria-label="Comparison basis" className="flex flex-wrap gap-1 rounded-lg bg-secondary p-1 text-sm" aria-describedby="comparison-description">
                  {([["recorded", "Previous month"], ["same", "Same sources"], ["off", "Off"]] as const).map(([key, label]) => (
                    <Link key={key} href={{ pathname: "/dashboard", query: { month, compare: key, spendGroup: params.spendGroup } }}
                      aria-current={(compare ? basis : "off") === key ? "page" : undefined}
                      className={cn("rounded-md px-3 py-2", (compare ? basis : "off") === key && "bg-card font-medium shadow-sm")}>{label}</Link>
                  ))}
                </nav>
              </> : (
                <nav aria-label="Browse years" className="flex gap-3 pb-2 text-sm font-medium">
                  {year > 1004 && <Link className="text-primary underline" href={periodLink(view, `${year - 1}-12`)}>Previous year</Link>}
                  {year < currentYear && <Link className="text-primary underline" href={periodLink(view, `${year + 1}-01`)}>Next year</Link>}
                </nav>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {view === "month" && <p id="comparison-description" className="text-sm text-muted-foreground">
              {!compare ? "Month-to-month comparison is off."
                : basis === "same" ? "Compares the prior month using only accounts with evidence in both months."
                : "Compares all recorded activity with the previous month. Coverage can differ."}
            </p>}
            {view === "month" && <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm">
              <div>
                <h2 className="font-semibold">Monthly files</h2>
                <div className="mt-2 flex flex-wrap gap-2">
                  {pending.map((source) => <Link key={source.id} className="rounded-md bg-secondary px-2.5 py-1.5 text-primary hover:underline"
                    href={{ pathname: "/import", query: { month, account: source.id }, hash: source.status === "missing" ? "upload" : "coverage-" + source.id }}>
                    {source.name} · {source.status === "missing" ? "Add statement" : "Review coverage"}
                  </Link>)}
                  {!pending.length && <p className="text-muted-foreground">No outstanding tracked statements</p>}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <Link className="font-medium text-primary underline" href={{ pathname: "/portfolio", query: { month }, hash: "import" }}>Optional broker files</Link>
                <Link className="rounded-md bg-primary px-3 py-2 font-medium text-primary-foreground" href={{ pathname: "/import", query: { month } }}>Import statements</Link>
              </div>
            </section>}
            <dl className="grid gap-3 md:grid-cols-3">
              {dashboardMetrics.map(({ key, label, color }) => {
                const status = totals.states[key];
                const detail = monthRow.metrics[key];
                return (
                  <div className="min-w-0 rounded-lg border bg-secondary/40 p-4" key={key}>
                    <dt className="flex items-center gap-2 text-sm font-bold">
                      <span aria-hidden="true" className="size-2.5 rounded-full" style={{ backgroundColor: `hsl(var(--chart-${color}))` }} />
                      {label}
                      <span className="ml-auto rounded border bg-card px-2 py-0.5 text-xs">{status.state}</span>
                    </dt>
                    <dd className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
                      <Link className="underline decoration-primary/40 underline-offset-4" href={{ pathname: "/transactions", query: { month, metric: key, view } }}>
                        <RecordedAmount value={totals[key]} />
                      </Link>
                    </dd>
                    <dd className="mt-1 text-sm text-muted-foreground">{metricDetails[key]}</dd>
                    {view === "month" && <dd className="mt-3 space-y-2 border-t pt-2">
                      <RankedBreakdown compact groups={rankedGroups(monthRow.contributions, key)} metric={key} query={{ month }} />
                      <div className="flex flex-wrap gap-3 text-sm font-medium text-primary">
                        <Link className="underline" href={{ pathname: "/transactions", query: { month, metric: key } }}>Explore {label.toLowerCase()} →</Link>
                        {key === "invested" && <Link className="underline" href={{ pathname: "/portfolio", query: { month } }}>Portfolio</Link>}
                      </div>
                    </dd>}
                    {view !== "month" && <dd className="mt-1 text-sm text-muted-foreground">{status.covered} of {rows.length} months with evidence · {status.reviewed} reviewed</dd>}
                    {view === "month" && status.state !== "Reviewed" && <dd className="mt-2 space-y-1 text-sm">
                      <p className="text-muted-foreground">
                        {detail.gaps.length ? `Needs statement review · ${detail.gaps.join(", ")}`
                          : detail.affected ? `${detail.affected} type questions`
                          : month === current ? "Month in progress" : "No required sources in this period"}
                      </p>
                      {detail.affected > 0 ? <Link className="text-primary underline" href={{ pathname: "/review", query: { month, metric: key } }}>Review {label.toLowerCase()}</Link>
                        : <Link className="text-primary underline" href={{ pathname: detail.gaps.length ? "/import" : "/accounts", query: { month } }}>{detail.gaps.length ? "Check statements" : "Account coverage"}</Link>}
                    </dd>}
                    {key === "invested" && unassigned > 0 && (
                      <dd className="mt-2 text-sm font-medium text-primary">
                        <Link className="underline" href={{ pathname: "/transactions", query: { month, metric: key, view, bucket: "Unassigned" }, hash: "activity" }}>
                          Assign {unassigned} investment{unassigned === 1 ? "" : "s"}
                        </Link>
                      </dd>
                    )}
                    {key === "invested" && totals.withdrawn !== 0 && (
                      <dd className="mt-1 text-sm text-muted-foreground">{formatCurrency(totals.withdrawn)} in recorded investment withdrawals</dd>
                    )}
                  </div>
                );
              })}
            </dl>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2 text-sm">
              <p className="text-muted-foreground">Coverage follows your tracked account roles and statement reviews.</p>
              <div className="flex flex-wrap gap-4 font-medium text-primary">
                <Link className="underline" href={{ pathname: "/review", query: { month } }}>Review totals</Link>
                <Link className="underline" href={{ pathname: "/review", query: { month }, hash: "transfers" }}>Transfers & repayments</Link>
                <Link className="underline" href={{ pathname: "/import", query: { month: coverageMonth } }}>Check statement coverage</Link>
                <Link className="underline" href={{ pathname: "/reports/monthly", query: { month } }}>Monthly report</Link>
              </div>
            </div>
          </CardContent>
        </Card>

        {view !== "month" && (
          <Card>
            <CardHeader><CardTitle>{view === "history" ? "Year by year" : "Month by month"}</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              {breakdown.some((row) => dashboardMetrics.some(({ key }) => row[key] !== null && row[key] !== 0))
                ? <CashFlowChart rows={breakdown} /> : null}
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full divide-y whitespace-nowrap text-right text-sm">
                  <thead className="bg-secondary/50">
                    <tr>
                      <th scope="col" className="px-4 py-2.5 text-left">Period</th>
                      {dashboardMetrics.map(({ key, label }) => <th scope="col" className="px-4 py-2.5" key={key}>{label}</th>)}
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {breakdown.map((row) => (
                      <tr key={row.key}>
                        <th scope="row" className="px-4 py-2.5 text-left font-medium">
                          <Link className="text-primary underline underline-offset-4" href={row.href}>{row.label}</Link>
                        </th>
                        {dashboardMetrics.map(({ key }) => (
                          <td key={key} className="px-4 py-2.5">
                            <Link className="underline decoration-primary/40 underline-offset-4" href={{ pathname: "/transactions", query: {
                              ...row.href.query, metric: key
                            } }}>
                              <RecordedAmount value={row[key]} />
                              <span className="ml-2 text-xs text-muted-foreground">{row.states[key].state}</span>
                            </Link>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        )}

        {snapshot && (
          <>
            {priorRow && <div className="grid gap-6 xl:grid-cols-2">
              <MonthlyChanges prior={priorRow} current={monthRow} basis={basis} />
              <Card>
                <CardHeader><CardTitle>What needs attention</CardTitle></CardHeader>
                <CardContent className="space-y-3 text-sm">
                  {dashboardMetrics.map(({ key, label }) => {
                    const detail = monthRow.metrics[key];
                    return <div className="border-b pb-2 last:border-b-0" key={key}>
                      <Link className="font-medium text-primary underline" href={{ pathname: "/review", query: { month, metric: key } }}>{label}</Link>
                      <p className="mt-1 text-muted-foreground">{detail.affected ? `${detail.affected} type questions to check.` : "No type questions."}{detail.gaps.length > 0 && ` Statement review pending for ${detail.gaps.join(", ")}.`}</p>
                    </div>;
                  })}
                </CardContent>
              </Card>
            </div>}
            <details className="rounded-lg border bg-card px-5 py-4 text-sm">
              <summary className="cursor-pointer font-medium">Unallocated for the month · {formatCurrency(snapshot.summary.leftover)}</summary>
              <p className="mt-2 text-muted-foreground">Earned + {formatCurrency(snapshot.summary.reimbursementTotal)} reimbursements − Spent − net Invested.</p>
            </details>
            {patterns && <div className="grid gap-6 xl:grid-cols-2">
              <SpendingPatterns month={month} patterns={patterns} hasSpend={totals.spent !== null} />
              <CategoryExpectations rows={snapshot.categorySpend} benchmarks={patterns.categoryBenchmarks} hasSpend={totals.spent !== null} />
            </div>}
            <div className="grid gap-6 xl:grid-cols-2">
              <SpendingBreakdown month={month} compare={compare ? basis : "off"} group={spendGroup}
                categories={snapshot.categorySpend} contributions={snapshot.contributions} />
              <DashboardCharts topMerchants={getTopMerchants(snapshot.contributions)} />
            </div>
            <div className="grid gap-6 xl:grid-cols-[0.8fr_1.2fr]">
              <Card>
                <CardHeader>
                  <CardTitle>Insights</CardTitle>
                  <CardDescription>Deterministic signals, no LLM guesswork.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {snapshot.insights.map((insight) => (
                    <div className="rounded-2xl border bg-card/80 p-4" key={insight.id}>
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
                <CardContent className="overflow-x-auto">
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
                    <tbody className="divide-y divide-border bg-card/70">
                      {largestTransactions.map((transaction) => (
                        <tr key={transaction.id}>
                          <td className="px-4 py-3">{new Date(transaction.date).toLocaleDateString("en-IN", { timeZone: "UTC" })}</td>
                          <td className="px-4 py-3">{transaction.displayName ?? transaction.rawDescription}</td>
                          <td className="px-4 py-3">{categoryLabel(transaction.category) ?? "Uncategorized"}</td>
                          <td className="px-4 py-3 capitalize">{transaction.type}</td>
                          <td className="px-4 py-3 text-right">{formatCurrency(Number(transaction.amount))}</td>
                        </tr>
                      ))}
                      {largestTransactions.length === 0 ? (
                        <tr>
                          <td className="px-4 py-8 text-center text-muted-foreground" colSpan={5}>
                            No spending or investment transactions recorded for this month.
                          </td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}

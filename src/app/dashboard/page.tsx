import { ChevronDown } from "lucide-react";
import Link from "next/link";

import { CashFlowChart } from "@/components/finance/cash-flow-chart";
import { TopMerchants } from "@/components/finance/top-merchants";
import { LargestTransactions } from "@/components/finance/largest-transactions";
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
import { dashboardMetrics, dashboardMonths, getDashboardData, summarizeDashboard, type DashboardMonth } from "@/lib/finance/dashboard";
import { resolveImportMonth } from "@/lib/finance/import-coverage";
import { createMonthPeriod } from "@/lib/finance/period";
import { getLargestTransactions, getMonthOptions, getPeriodFinanceSnapshot, getTopMerchants } from "@/lib/finance/queries";
import { cn, formatCurrency } from "@/lib/utils";

const views = [
  { key: "month", label: "Month" },
  { key: "year", label: "Year" },
  { key: "history", label: "5 years" }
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

  const comparisonControls = (
    <nav aria-label="Comparison basis" className="grid w-full grid-cols-[1fr_1fr_auto] gap-1 rounded-lg bg-secondary p-1 sm:w-fit">
      {([["recorded", "Previous month"], ["same", "Same sources"], ["off", "Off"]] as const).map(([key, label]) => (
        <Link key={key} href={{ pathname: "/dashboard", query: { month, compare: key, spendGroup: params.spendGroup }, hash: "comparison" }}
          aria-current={(compare ? basis : "off") === key ? "page" : undefined}
          className={cn("flex min-h-11 min-w-11 items-center justify-center rounded-md px-2 text-center text-sm font-medium sm:px-3",
            (compare ? basis : "off") === key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
          {label}
        </Link>
      ))}
    </nav>
  );

  return (
    <AppShell pathname="/dashboard">
      <div className="space-y-4 sm:space-y-6">
        <Card>
          <CardHeader className="gap-3 p-4 sm:gap-4 sm:p-6 xl:flex-row xl:items-end xl:justify-between">
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</h1>
              {view === "month" && month === current && <CardDescription>In progress</CardDescription>}
              {view !== "month" && year === currentYear && <CardDescription>Through {createMonthPeriod(current).label}</CardDescription>}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:gap-3">
              <nav aria-label="Dashboard period" className="grid grid-cols-3 gap-1 rounded-lg bg-secondary p-1 text-sm font-medium sm:flex">
                {views.map(({ key, label }) => (
                  <Link key={key} href={periodLink(key, month)} aria-current={key === view ? "page" : undefined}
                    className={cn("flex min-h-11 items-center justify-center rounded-md px-3", key === view ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                    {label}
                  </Link>
                ))}
              </nav>
              {view === "month" ? (
                <MonthPicker month={month} options={monthOptions} hideLabel />
              ) : (
                <nav aria-label="Browse years" className="flex items-center gap-4 text-sm font-medium">
                  {year > 1004 && <Link className="inline-flex min-h-11 items-center text-primary underline" href={periodLink(view, `${year - 1}-12`)}>Previous year</Link>}
                  {year < currentYear && <Link className="inline-flex min-h-11 items-center text-primary underline" href={periodLink(view, `${year + 1}-01`)}>Next year</Link>}
                </nav>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-3 px-4 pb-4 sm:px-6 sm:pb-6">
            <dl className="grid gap-2 sm:gap-3 md:grid-cols-3">
              {dashboardMetrics.map(({ key, label, color }) => {
                const status = totals.states[key];
                const detail = monthRow.metrics[key];
                const metricBreakdown = (
                  <div className="space-y-2">
                    <p className="text-sm text-muted-foreground">{metricDetails[key]}</p>
                    {view === "month" ? <>
                      <RankedBreakdown compact groups={rankedGroups(monthRow.contributions, key)} metric={key} query={{ month }} />
                      <div className="flex flex-wrap items-center gap-x-4 text-sm font-medium text-primary">
                        <Link className="inline-flex min-h-11 items-center underline" href={{ pathname: "/transactions", query: { month, metric: key } }}>Explore {label.toLowerCase()} →</Link>
                        {key === "invested" && <Link className="inline-flex min-h-11 items-center underline" href={{ pathname: "/portfolio", query: { month } }}>Portfolio</Link>}
                      </div>
                    </> : <p className="text-sm text-muted-foreground">{status.covered} of {rows.length} months with evidence · {status.reviewed} reviewed</p>}
                    {view === "month" && status.state !== "Reviewed" && (
                      <div className="space-y-1 text-sm">
                        <p className="text-muted-foreground">
                          {detail.gaps.length ? `Needs statement review · ${detail.gaps.join(", ")}`
                            : detail.affected ? `${detail.affected} type questions`
                            : month === current ? "Month in progress" : "No required sources in this period"}
                        </p>
                        {detail.affected > 0 ? <Link className="text-primary underline" href={{ pathname: "/review", query: { month, metric: key } }}>Review {label.toLowerCase()}</Link>
                          : <Link className="text-primary underline" href={{ pathname: detail.gaps.length ? "/import" : "/accounts", query: { month } }}>{detail.gaps.length ? "Check statements" : "Account coverage"}</Link>}
                      </div>
                    )}
                    {key === "invested" && unassigned > 0 && (
                      <p className="text-sm font-medium text-primary">
                        <Link className="underline" href={{ pathname: "/transactions", query: { month, metric: key, view, bucket: "Unassigned" }, hash: "activity" }}>
                          Assign {unassigned} investment{unassigned === 1 ? "" : "s"}
                        </Link>
                      </p>
                    )}
                    {key === "invested" && totals.withdrawn !== 0 && (
                      <p className="text-sm text-muted-foreground">{formatCurrency(totals.withdrawn)} in recorded investment withdrawals</p>
                    )}
                  </div>
                );

                return (
                  <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 rounded-lg border bg-secondary/40 px-3 pt-2 md:block md:p-4" key={key}>
                    <dt className="grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-0.5 text-sm font-bold md:flex md:flex-wrap">
                      <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: `hsl(var(--chart-${color}))` }} />
                      {label}
                      <span className="col-start-2 w-fit rounded border bg-card px-1.5 text-xs font-medium text-muted-foreground md:ml-auto">{status.state}</span>
                    </dt>
                    <dd className="text-lg font-bold tracking-tight md:mt-1 md:text-2xl 2xl:text-3xl">
                      <Link aria-label={`Explore ${label.toLowerCase()}: ${totals[key] === null ? "No records" : formatCurrency(totals[key])}`}
                        className="inline-flex min-h-11 items-center underline decoration-primary/40 underline-offset-4"
                        href={{ pathname: "/transactions", query: { month, metric: key, view } }}>
                        <RecordedAmount value={totals[key]} />
                      </Link>
                    </dd>
                    <dd className="col-span-2 border-t md:hidden">
                      <details className="group">
                        <summary aria-label={`${label} details`} className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-xs font-medium text-muted-foreground [&::-webkit-details-marker]:hidden">
                          Details <ChevronDown aria-hidden="true" className="size-4 group-open:rotate-180" />
                        </summary>
                        <div className="pb-3">{metricBreakdown}</div>
                      </details>
                    </dd>
                    <dd className="mt-2 hidden border-t pt-2 md:block">{metricBreakdown}</dd>
                  </div>
                );
              })}
            </dl>
            {view === "month" && (
              <nav aria-label="Jump to dashboard section" className="grid grid-cols-3 gap-1 text-center text-sm font-medium text-primary md:hidden">
                <a className="flex min-h-11 items-center justify-center rounded-md bg-secondary/50 px-1" href="#comparison">Changes</a>
                <a className="flex min-h-11 items-center justify-center rounded-md bg-secondary/50 px-1" href="#where-it-went">Spending</a>
                <a className="flex min-h-11 items-center justify-center rounded-md bg-secondary/50 px-1" href="#largest-transactions">Transactions</a>
              </nav>
            )}
          </CardContent>
        </Card>

        {view !== "month" && (
          <Card className="min-w-0">
            <CardHeader className="p-4 sm:p-6"><CardTitle>{view === "history" ? "Year by year" : "Month by month"}</CardTitle></CardHeader>
            <CardContent className="space-y-4 px-4 pb-4 sm:px-6 sm:pb-6">
              {breakdown.some((row) => dashboardMetrics.some(({ key }) => row[key] !== null && row[key] !== 0))
                ? <CashFlowChart rows={breakdown} /> : null}
              <ul className="divide-y rounded-lg border px-3 text-sm md:hidden">
                {breakdown.map((row) => (
                  <li key={row.key} className="pb-2">
                    <Link className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4" href={row.href}>{row.label}</Link>
                    <dl className="space-y-1 pb-1">
                      {dashboardMetrics.map(({ key, label, color }) => (
                        <div key={key} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-2">
                          <dt className="flex items-center gap-2 text-muted-foreground">
                            <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: `hsl(var(--chart-${color}))` }} />
                            {label}
                          </dt>
                          <dd>
                            <Link className="inline-flex min-h-8 items-center gap-2 underline decoration-primary/40 underline-offset-4"
                              href={{ pathname: "/transactions", query: { ...row.href.query, metric: key } }}>
                              <RecordedAmount value={row[key]} />
                              <span className="text-xs text-muted-foreground">{row.states[key].state}</span>
                            </Link>
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </li>
                ))}
              </ul>
              <div className="hidden overflow-x-auto rounded-lg border md:block">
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
            {priorRow ? <MonthlyChanges prior={priorRow} current={monthRow} basis={basis} controls={comparisonControls} /> : (
              <Card id="comparison" className="scroll-mt-3">
                <CardHeader className="p-4 sm:p-6"><CardTitle>What changed</CardTitle></CardHeader>
                <CardContent className="space-y-2 px-4 pb-4 sm:px-6 sm:pb-6">
                  {comparisonControls}
                  <p className="text-sm text-muted-foreground">{month <= "1000-01" ? "No previous month is available." : "Month-to-month comparison is off."}</p>
                </CardContent>
              </Card>
            )}
            <div className="grid grid-cols-1 gap-4 sm:gap-6 xl:grid-cols-2">
              <SpendingBreakdown month={month} compare={compare ? basis : "off"} group={spendGroup}
                categories={snapshot.categorySpend} contributions={snapshot.contributions} />
              <TopMerchants topMerchants={getTopMerchants(snapshot.contributions)} />
            </div>
            <details className="rounded-lg border bg-card px-4 text-sm sm:px-6">
              <summary className="cursor-pointer py-4 font-medium">Unallocated for the month · {formatCurrency(snapshot.summary.leftover)}</summary>
              <p className="pb-4 text-muted-foreground">Earned + {formatCurrency(snapshot.summary.reimbursementTotal)} reimbursements − Spent − net Invested.</p>
            </details>
            {patterns && <div className="grid grid-cols-1 gap-4 sm:gap-6 xl:grid-cols-2">
              <SpendingPatterns month={month} patterns={patterns} hasSpend={totals.spent !== null} />
              <CategoryExpectations rows={snapshot.categorySpend} benchmarks={patterns.categoryBenchmarks} hasSpend={totals.spent !== null} />
            </div>}
            <div className="grid grid-cols-1 gap-4 sm:gap-6 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
              <Card>
                <CardHeader className="p-4 sm:p-6"><CardTitle>Insights</CardTitle></CardHeader>
                <CardContent className="space-y-3 px-4 pb-4 sm:px-6 sm:pb-6">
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

              <LargestTransactions transactions={largestTransactions} showCategory />
            </div>

            <Card>
              <details className="px-4 sm:px-6">
                <summary className="cursor-pointer py-4 font-semibold">
                  Monthly files{pending.length > 0 && ` · ${pending.length} need attention`}
                </summary>
                <div className="space-y-3 pb-4 text-sm">
                  {pending.length > 0 ? <ul className="divide-y">
                    {pending.map((source) => <li key={source.id}>
                      <Link className="inline-flex min-h-11 items-center text-primary underline"
                        href={{ pathname: "/import", query: { month, account: source.id }, hash: source.status === "missing" ? "upload" : "coverage-" + source.id }}>
                        {source.name} · {source.status === "missing" ? "Add statement" : "Review coverage"}
                      </Link>
                    </li>)}
                  </ul> : <p className="text-muted-foreground">No outstanding tracked statements</p>}
                  <div className="flex flex-wrap gap-3 font-medium text-primary">
                    <Link className="inline-flex min-h-11 items-center underline" href={{ pathname: "/portfolio", query: { month }, hash: "import" }}>Optional broker files</Link>
                    <Link className="inline-flex min-h-11 items-center rounded-md bg-primary px-3 text-primary-foreground" href={{ pathname: "/import", query: { month } }}>Import statements</Link>
                  </div>
                </div>
              </details>
            </Card>
          </>
        )}
        <nav aria-label="Review and reports" className="flex flex-wrap gap-x-4 px-1 text-sm font-medium text-primary">
          <Link className="inline-flex min-h-11 items-center underline" href={{ pathname: "/review", query: { month } }}>Review totals</Link>
          <Link className="inline-flex min-h-11 items-center underline" href={{ pathname: "/review", query: { month }, hash: "transfers" }}>Transfers & repayments</Link>
          <Link className="inline-flex min-h-11 items-center underline" href={{ pathname: "/import", query: { month: coverageMonth } }}>Check statement coverage</Link>
          <Link className="inline-flex min-h-11 items-center underline" href={{ pathname: "/reports/monthly", query: { month } }}>Monthly report</Link>
        </nav>
      </div>
    </AppShell>
  );
}

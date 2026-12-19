import Link from "next/link";

import { ComparisonDrivers } from "@/components/finance/month-comparison";
import { contributionGroup, previousMonth } from "@/lib/finance/month-comparison";
import { OneOffButton } from "@/components/finance/one-off-button";
import { MonthPicker } from "@/components/finance/month-picker";
import { AppShell } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { headlineMetrics, type HeadlineMetric } from "@/lib/finance/contributions";
import { dashboardMonths, getDashboardData, summarizeDashboard } from "@/lib/finance/dashboard";
import { resolveImportMonth } from "@/lib/finance/import-coverage";
import { getMonthOptions } from "@/lib/finance/queries";
import { createMonthPeriod } from "@/lib/finance/period";
import { formatCurrency, formatDateLabel, formatSignedCurrency, toTitleCase } from "@/lib/utils";

export async function MetricTransactions({ metric, params }: {
  metric: HeadlineMetric;
  params: { month?: string; view?: string; group?: string; search?: string; page?: string; compare?: string };
}) {
  const { selected: month, current } = resolveImportMonth(params.month);
  const view = params.view === "year" || params.view === "history" ? params.view : "month";
  const months = dashboardMonths(view, month, current);
  const first = createMonthPeriod(months[0]);
  const last = createMonthPeriod(months.at(-1));
  const period = view === "month" ? first.label : `${first.label} – ${last.label}`;
  const group = params.group === "account" || params.group === "merchant" ? params.group : "default";
  const search = typeof params.search === "string" ? params.search.trim() : "";
  const basis = params.compare === "same" ? "same" : "recorded";
  const comparing = view === "month" && month > "1000-01" && (params.compare === "same" || params.compare === "recorded");
  const [data, monthOptions] = await Promise.all([
    getDashboardData(comparing ? [previousMonth(month), ...months] : months),
    getMonthOptions({ selected: month, current })
  ]);
  const currentRow = comparing ? data.rows[1] : data.rows[0];
  const totals = summarizeDashboard(comparing ? [currentRow] : data.rows);
  const contributions = comparing ? currentRow.contributions : data.rows.flatMap((row) => row.contributions);
  const rows = contributions.filter((row) => row.metric === metric && row.paise !== 0);
  const filtered = rows.filter((row) => !search || [row.label, row.description, row.account, row.category, row.merchant, row.destination]
    .some((value) => value?.toLowerCase().includes(search.toLowerCase())));
  const subtotal = filtered.reduce((sum, row) => sum + row.paise, 0);
  const zero = contributions.filter((row) => row.metric === metric && row.paise === 0);
  const pageSize = 50;
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const page = Math.min(pages, Math.max(1, Number.parseInt(params.page ?? "", 10) || 1));
  const query = { month, metric, view, group, search, ...(comparing ? { compare: basis } : {}) };
  const grouping = new Map<string, number>();

  for (const row of filtered) {
    const label = contributionGroup(row, metric, group);
    grouping.set(label, (grouping.get(label) ?? 0) + row.paise);
  }
  const groups = [...grouping].sort(([, a], [, b]) => Math.abs(b) - Math.abs(a));

  return (
    <AppShell pathname="/transactions">
      <div className="space-y-6">
        <Card>
          <CardHeader className="gap-4 md:flex-row md:items-start md:justify-between">
            <div>
              <CardTitle>{toTitleCase(metric)} · {period}</CardTitle>
              <CardDescription className="mt-2 text-xl tabular-nums">{totals[metric] === null ? "No recorded total" : formatCurrency(totals[metric])} <span className="text-sm">{totals.states[metric].state}</span></CardDescription>
              <nav aria-label="Transaction view" className="mt-3 flex flex-wrap gap-4 text-sm text-primary">
                {headlineMetrics.map((key) => <Link key={key} className="underline" aria-current={key === metric ? "page" : undefined} href={{ pathname: "/transactions", query: { ...query, metric: key } }}>{toTitleCase(key)}</Link>)}
                <Link className="underline" href={{ pathname: "/transactions", query: { month } }}>Account ledger</Link>
                {view === "month" && <Link className="underline" href={{ pathname: "/transactions", query: { ...query, compare: comparing && basis === "recorded" ? "same" : "recorded" } }}>{comparing && basis === "recorded" ? "Compare same sources" : "Compare recorded totals"}</Link>}
                <Link className="underline" href={{ pathname: "/dashboard", query: { month, view, ...(comparing ? { compare: basis } : {}) } }}>Back to Month</Link>
              </nav>
            </div>
            <MonthPicker month={month} options={monthOptions} />
          </CardHeader>
          <CardContent>
            <form method="get" className="flex flex-wrap gap-3">
              <input name="month" type="hidden" value={month} />
              <input name="metric" type="hidden" value={metric} />
              <input name="view" type="hidden" value={view} />
              {comparing && <input name="compare" type="hidden" value={basis} />}
              <Select name="group" defaultValue={group} aria-label="Group by" className="w-auto">
                <option value="default">By {metric === "spent" ? "category" : metric === "invested" ? "destination" : "income source"}</option>
                <option value="merchant">By merchant</option>
                <option value="account">By account</option>
              </Select>
              <Input aria-label="Search contributions" className="w-auto" name="search" defaultValue={search} placeholder="Search contributions" />
              <Button type="submit">Apply filters</Button>
            </form>
            {search && <p className="mt-3 text-sm">Filtered subtotal {formatCurrency(subtotal / 100)} across {filtered.length} rows</p>}
          </CardContent>
        </Card>

        {comparing && <ComparisonDrivers current={currentRow} prior={data.rows[0]} metric={metric} basis={basis} group={group} />}

        {groups.length > 0 && <Card>
          <CardHeader><CardTitle>Breakdown</CardTitle></CardHeader>
          <CardContent>
            <dl className="divide-y text-sm tabular-nums">
              {groups.map(([label, amount]) => <div key={label} className="flex justify-between gap-3 py-2"><dt>{label}</dt><dd>{formatSignedCurrency(amount / 100)}</dd></div>)}
            </dl>
          </CardContent>
        </Card>}

        <Card>
          <CardHeader><CardTitle>Contributions</CardTitle></CardHeader>
          <CardContent className="space-y-4 overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead className="border-b"><tr>
                <th scope="col" className="py-2 pr-4 text-left">Date</th>
                <th scope="col" className="text-left">Transaction or adjustment</th>
                <th scope="col" className="px-4 text-right">Original</th>
                <th scope="col" className="text-right">Impact</th>
              </tr></thead>
              <tbody className="divide-y">
                {filtered.slice((page - 1) * pageSize, page * pageSize).map((row) => (
                  <tr key={row.source + row.id}>
                    <td className="whitespace-nowrap py-3 pr-4 align-top">{formatDateLabel(row.date)}</td>
                    <td className="py-3">
                      <p className="font-medium">{row.label}</p>
                      {row.description && row.description !== row.label && <p className="text-muted-foreground">{row.description}</p>}
                      <p className="text-muted-foreground">{[row.account, row.reason, row.decision?.startsWith("rule:") ? "Remembered type rule" : row.decision ? "Manual type decision" : "Recorded type"].filter(Boolean).join(" · ")}</p>
                      <div className="mt-1 flex flex-wrap gap-3">
                        {row.receiptId ? (
                          <Link className="text-primary underline" href={{ pathname: "/transactions", query: { statement: row.receiptId, month: row.month } }}>Statement rows</Link>
                        ) : <span className="text-muted-foreground">{row.source === "transaction" ? "Manual entry" : row.source === "shared" ? "Shared adjustment" : "Monthly summary"}</span>}
                        {row.source === "transaction" && (
                          <Link className="text-primary underline" href={{ pathname: "/review", query: { month: row.month, transaction: row.id } }}>Change type</Link>
                        )}
                        {row.source === "transaction" && row.type === "investment" && row.direction === "outflow" &&
                          <Link className="text-primary underline" href={`/transactions/investments/${row.id}`}>Fund details</Link>}
                      </div>
                      {row.source === "transaction" && row.type === "expense" && row.paise > 0 &&
                        <div className="mt-2"><OneOffButton id={row.id} marked={row.oneOff} /></div>}
                    </td>
                    <td className="whitespace-nowrap px-4 text-right">{formatSignedCurrency(row.originalPaise / 100 * (row.direction === "outflow" ? -1 : 1))}</td>
                    <td className="whitespace-nowrap text-right">{formatSignedCurrency(row.paise / 100)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!filtered.length && <p className="text-sm text-muted-foreground">No contributions match this view.</p>}
            {pages > 1 && <nav className="flex justify-between gap-3 text-sm text-primary" aria-label="Contribution pages">
              {page > 1 && <Link className="underline" href={{ pathname: "/transactions", query: { ...query, page: page - 1 } }}>Previous</Link>}
              <span className="text-muted-foreground">Page {page} of {pages}</span>
              {page < pages && <Link className="underline" href={{ pathname: "/transactions", query: { ...query, page: page + 1 } }}>Next</Link>}
            </nav>}
            {zero.length > 0 && <details className="text-sm">
              <summary className="cursor-pointer">{zero.length} rows with zero impact</summary>
              <ul className="mt-2 space-y-1">{zero.map((row) => <li key={row.source + row.id}>{row.label} · {row.reason}</li>)}</ul>
            </details>}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}

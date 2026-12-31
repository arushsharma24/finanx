import { DestinationEditor, DestinationOptions } from "./investment-destination";
import Link from "next/link";

import { PortfolioSummary } from "./portfolio-summary";
import { ComparisonDrivers } from "@/components/finance/month-comparison";
import { RankedBreakdown } from "./ranked-breakdown";
import { contributionGroup, previousMonth, rankedGroups } from "@/lib/finance/month-comparison";
import { OneOffButton } from "@/components/finance/one-off-button";
import { MonthPicker } from "@/components/finance/month-picker";
import { AppShell } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { headlineMetrics, toPaise, type HeadlineMetric } from "@/lib/finance/contributions";
import type { TransactionWithRelations } from "@/lib/finance/types";
import { dashboardMonths, getDashboardData, summarizeDashboard } from "@/lib/finance/dashboard";
import { resolveImportMonth } from "@/lib/finance/import-coverage";
import { getMonthOptions } from "@/lib/finance/queries";
import { prisma } from "@/lib/prisma";
import { positionKey } from "@/lib/finance/portfolio";
import { createMonthPeriod, formatMonthValue } from "@/lib/finance/period";
import { formatCurrency, formatDateLabel, formatSignedCurrency, toTitleCase } from "@/lib/utils";

export async function MetricTransactions({ metric, params }: {
  metric: HeadlineMetric;
  params: { month?: string; view?: string; group?: string; search?: string; page?: string; compare?: string; bucket?: string; sort?: string; order?: string };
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
  const matched = rows.filter((row) => !search || [contributionGroup(row, metric, group), row.label, row.description, row.account, row.category, row.merchant, row.destination]
    .some((value) => value?.toLowerCase().includes(search.toLowerCase())));
  const groups = rankedGroups(matched, metric, group);
  const bucket = params.bucket;
  const sort = params.sort === "date" || params.sort === "original" || params.sort === "label" ? params.sort : "impact";
  const order = params.order === "asc" ? "asc" : "desc";
  const filtered = matched.filter((row) => !bucket || contributionGroup(row, metric, group) === bucket)
    .sort((a, b) => {
      const diff = sort === "date" ? a.date.getTime() - b.date.getTime()
        : sort === "label" ? a.label.localeCompare(b.label)
        : sort === "original" ? a.originalPaise - b.originalPaise : Math.abs(a.paise) - Math.abs(b.paise);
      return (order === "asc" ? diff : -diff) || b.date.getTime() - a.date.getTime() || a.id.localeCompare(b.id);
    });
  const subtotal = filtered.reduce((sum, row) => sum + row.paise, 0);
  const zero = contributions.filter((row) => row.metric === metric && row.paise === 0);
  const pageSize = 50;
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const page = Math.min(pages, Math.max(1, Number.parseInt(params.page ?? "", 10) || 1));
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize);
  const linkedTrades = metric === "invested" ? await prisma.portfolioEntry.findMany({
    where: { transactionId: { in: visible.filter((row) => row.source === "transaction").map((row) => row.id) } },
    select: { id: true, transactionId: true, source: true, instrument: true, date: true, units: true, action: true }
  }) : [];
  const query = { month, metric, view, group, search, sort, order, bucket, ...(comparing ? { compare: basis } : {}) };
  const header = (key: string, title: string, className: string) => (
    <th scope="col" className={className} aria-sort={sort === key ? (order === "asc" ? "ascending" : "descending") : "none"}>
      <Link href={{ pathname: "/transactions", query: { ...query, sort: key, order: key === sort && order === "desc" ? "asc" : "desc" }, hash: "activity" }}>
        {title} {sort === key ? order === "asc" ? "↑" : "↓" : "↕"}
      </Link>
    </th>
  );

  return (
    <AppShell pathname="/transactions">
      <div className="space-y-6">
        <Card>
          <CardHeader className="gap-4 md:flex-row md:items-start md:justify-between">
            <div>
              <CardTitle>{toTitleCase(metric)} · {period}</CardTitle>
              <CardDescription className="mt-2 text-xl tabular-nums">{totals[metric] === null ? "No recorded total" : formatCurrency(totals[metric])} <span className="text-sm">{totals.states[metric].state}</span></CardDescription>
              <nav aria-label="Transaction view" className="mt-3 flex flex-wrap gap-4 text-sm text-primary">
                {headlineMetrics.map((key) => <Link key={key} className="underline" aria-current={key === metric ? "page" : undefined} href={{ pathname: "/transactions", query: { month, view, metric: key } }}>{toTitleCase(key)}</Link>)}
                <Link className="underline" href={{ pathname: "/transactions", query: { month } }}>Account ledger</Link>
                {view === "month" && <Link className="underline" href={{ pathname: "/transactions", query: { ...query, compare: comparing && basis === "recorded" ? "same" : "recorded" } }}>{comparing && basis === "recorded" ? "Compare same sources" : "Compare recorded totals"}</Link>}
                <Link className="underline" href={{ pathname: "/dashboard", query: { month, view, ...(comparing ? { compare: basis } : {}) } }}>Back to Overview</Link>
              </nav>
            </div>
            <MonthPicker month={month} options={monthOptions} />
          </CardHeader>
          <CardContent>
            <form method="get" className="flex flex-wrap gap-3">
              <input name="month" type="hidden" value={month} />
              <input name="metric" type="hidden" value={metric} />
              <input name="view" type="hidden" value={view} />
              <input name="sort" type="hidden" value={sort} />
              <input name="order" type="hidden" value={order} />
              {comparing && <input name="compare" type="hidden" value={basis} />}
              <Select name="group" defaultValue={group} aria-label="Group by" className="w-auto">
                <option value="default">By {metric === "spent" ? "category" : metric === "invested" ? "destination" : "income source"}</option>
                <option value="merchant">By merchant</option>
                <option value="account">By account</option>
              </Select>
              <Input aria-label="Search contributions" className="w-auto" name="search" defaultValue={search} placeholder="Search contributions" />
              <Button type="submit">Apply filters</Button>
            </form>
          </CardContent>
        </Card>

        <div className={metric === "spent" ? "" : "grid gap-4 xl:grid-cols-2"}>
          <Card>
            <CardHeader><CardTitle>{group !== "default" ? "By " + group : metric === "spent" ? "Top spending categories" : metric === "earned" ? "Income sources" : "Where you invested"}</CardTitle>
              <CardDescription>Choose a group to see its transactions. Grey bars reduce the total.</CardDescription>
            </CardHeader>
            <CardContent>
              {groups.length ? <RankedBreakdown groups={groups} query={query} metric={metric} /> : "No matching activity."}
            </CardContent>
          </Card>
          {metric === "earned" && <OtherCredits rows={months.flatMap((key) => data.byMonth.get(key)?.transactions ?? [])} />}
          {metric === "invested" && <PortfolioSummary month={months[months.length - 1]} />}
        </div>

        <Card id="activity" className="scroll-mt-4">
          <CardHeader>
            <CardTitle>{bucket || "All transactions"} · {filtered.length}</CardTitle>
            {metric === "invested" && bucket === "Unassigned" && group === "default" &&
              <CardDescription>Choose Assign destination on each transaction to identify its fund or broker. Categories are separate.</CardDescription>}
            {(search || bucket) && <CardDescription>Filtered subtotal {formatCurrency(subtotal / 100)}{" · "}
              <Link className="text-primary underline" href={{ pathname: "/transactions", query: { ...query, bucket: undefined, search: "" }, hash: "activity" }}>Show all</Link>
            </CardDescription>}
          </CardHeader>
          <CardContent className="space-y-4 overflow-x-auto">
            {metric === "invested" && <DestinationOptions />}
            <table className="w-full text-sm tabular-nums">
              <thead className="border-b"><tr>
                {header("date", "Date", "py-2 pr-4 text-left")}
                {header("label", "Transaction or adjustment", "text-left")}
                {header("original", "Amount", "px-4 text-right")}
                {header("impact", "Impact", "text-right")}
              </tr></thead>
              <tbody className="divide-y">
                {visible.map((row) => (
                  <tr key={row.source + row.id}>
                    <td className="whitespace-nowrap py-3 pr-4 align-top">{formatDateLabel(row.date)}</td>
                    <td className="py-3">
                      <p className="text-xs font-semibold text-primary">{contributionGroup(row, metric, group)}</p>
                      <p className="break-words font-medium">{row.label}</p>
                      {row.description && row.description !== row.label && <p className="text-muted-foreground">{row.description}</p>}
                      <p className="text-muted-foreground">{[row.account, row.reason, row.decision?.startsWith("rule:") ? "Remembered type rule" : row.decision ? "Manual type decision" : "Recorded type"].filter(Boolean).join(" · ")}</p>
                      <div className="mt-1 flex flex-wrap gap-3">
                        {row.receiptId ? (
                          <Link className="text-primary underline" href={{ pathname: "/transactions", query: { statement: row.receiptId, month: formatMonthValue(row.date) } }}>Statement rows</Link>
                        ) : <span className="text-muted-foreground">{row.source === "transaction" ? "Manual entry" : row.source === "shared" ? "Shared adjustment" : "Monthly summary"}</span>}
                        {row.source === "transaction" && (
                          <Link className="text-primary underline" href={{ pathname: "/review", query: { month: formatMonthValue(row.date), transaction: row.id } }}>Change type</Link>
                        )}
                        {row.source === "transaction" && metric === "earned" && (
                          <Link className="text-primary underline" href={{ pathname: "/transactions", query: { month: formatMonthValue(row.date), edit: row.id }, hash: "edit-transaction" }}>Edit category</Link>
                        )}
                        {row.source === "transaction" && row.type === "investment" &&
                          <Link className="text-primary underline" href={`/transactions/investments/${row.id}`}>Holdings & links</Link>}
                      </div>
                      {row.source === "transaction" && row.type === "investment" &&
                        <DestinationEditor id={row.id} value={row.destination} />}
                      {linkedTrades.filter((item) => item.transactionId === row.id).map((item) =>
                        <Link className="mt-1 block rounded bg-secondary px-2 py-1 font-medium text-primary hover:underline" key={item.id}
                          href={{ pathname: "/portfolio", query: { month: formatMonthValue(item.date), holding: positionKey(item.source, item.instrument) }, hash: "history" }}>
                          ↳ {formatDateLabel(item.date)} · {item.action} {item.units?.toString()} × {item.instrument}
                        </Link>)}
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
              {page > 1 && <Link className="underline" href={{ pathname: "/transactions", query: { ...query, page: page - 1 }, hash: "activity" }}>Previous</Link>}
              <span className="text-muted-foreground">Page {page} of {pages}</span>
              {page < pages && <Link className="underline" href={{ pathname: "/transactions", query: { ...query, page: page + 1 }, hash: "activity" }}>Next</Link>}
            </nav>}
            {zero.length > 0 && <details className="text-sm">
              <summary className="cursor-pointer">{zero.length} rows with zero impact</summary>
              <ul className="mt-2 space-y-1">{zero.map((row) => <li key={row.source + row.id}>{row.label} · {row.reason}</li>)}</ul>
            </details>}
          </CardContent>
        </Card>
        {comparing && <ComparisonDrivers current={currentRow} prior={data.rows[0]} metric={metric} basis={basis} group={group} />}
      </div>
    </AppShell>
  );
}

// Incoming money stays on the bank date even when its spending effect belongs to an earlier expense.
function OtherCredits({ rows }: { rows: TransactionWithRelations[] }) {
  const kinds = [
    ["refund", "Refunds", "Reduce Spent"],
    ["split_settlement", "Split settlements", "Linked repayments reduce spending in the original expense month unless your share is already recorded."],
    ["reimbursement", "Reimbursements", "Added to unallocated cash"],
    ["transfer", "Transfers & card repayments", "Excluded from all totals"],
    ["investment", "Investment withdrawals", "Reduce Invested"],
    ["unknown", "Unresolved credits", "Review the purpose"]
  ];
  const credits = rows.filter((row) => row.direction === "inflow" && kinds.some(([type]) => type === row.type));
  return <Card>
    <CardHeader><CardTitle>Other money in</CardTitle><CardDescription>These credits are outside Earned. Expand a row to review it.</CardDescription></CardHeader>
    <CardContent className="divide-y text-sm">
      {kinds.map(([type, label, effect]) => {
        const items = credits.filter((row) => row.type === type);
        if (!items.length) return null;
        return <details key={type} className="py-2">
          <summary className="cursor-pointer"><span className="float-right font-medium tabular-nums">{formatCurrency(items.reduce((sum, row) => sum + toPaise(row.amount), 0) / 100)}</span>{label}</summary>
          <p className="my-2 text-muted-foreground">{effect}</p>
          {items.map((row) => <p className="my-1" key={row.id}>
            {formatDateLabel(row.date)} · {row.displayName ?? row.rawDescription} · {formatCurrency(Number(row.amount))}{" "}
            <Link className="text-primary underline" href={{ pathname: "/review", query: { month: formatMonthValue(row.date), transaction: row.id } }}>Review</Link>
          </p>)}
        </details>;
      })}
      {!credits.length && <p>No other credits recorded.</p>}
    </CardContent>
  </Card>;
}

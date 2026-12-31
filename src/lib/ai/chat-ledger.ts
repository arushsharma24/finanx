import { TransactionType } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import { formatCurrency, formatSignedCurrency } from "@/lib/utils";
import { categoryLabel, categoryWithParent } from "@/lib/finance/category-paths";
import { headlineMetrics, toPaise, type HeadlineMetric } from "@/lib/finance/contributions";
import { dashboardMetrics, dashboardMonths, getDashboardData, summarizeDashboard, type DashboardMonth } from "@/lib/finance/dashboard";
import { buildTransactionFingerprint } from "@/lib/finance/duplicates";
import { compareMonths, contributionGroup, previousMonth, rankedGroups, type ComparisonBasis, type ContributionGroup } from "@/lib/finance/month-comparison";
import { createMonthPeriod } from "@/lib/finance/period";
import { ledgerDescriptionFilter } from "@/lib/finance/queries";

import type { ChatEvidence, ChatScope } from "./chat-types";

const formatMetric = (metric: HeadlineMetric) => dashboardMetrics.find(item => item.key === metric)!.label;
const limit = 8;
const trim = (text: string) => text.length > 88 ? text.slice(0, 85) + "…" : text;

export function scopedLedger(scope: ChatScope, current: string) {
  const months = dashboardMonths(scope.view, scope.month, current);
  const first = createMonthPeriod(months[0]);
  const last = createMonthPeriod(months[months.length - 1]);
  const date = { gte: first.startDate, lte: last.endDate };
  const label = scope.view === "year" ? scope.month.slice(0, 4) : first.label;
  const ledgerQuery = { start: first.startDate.toISOString().slice(0, 10), end: last.endDate.toISOString().slice(0, 10) };
  return { months, date, label, ledgerQuery };
}

export function overviewEvidence(scope: ChatScope, rows: DashboardMonth[], label: string): ChatEvidence {
  const totals = summarizeDashboard(rows);
  const amount = (value: number | null, state: string) =>
    value === null || state === "Missing" ? "Missing" : formatCurrency(value) + (state === "Partial" ? " · Partial" : "");
  return {
    title: label + " overview",
    detail: "Invested is net of withdrawals. Partial amounts reflect the activity recorded so far.",
    columns: ["Period", ...dashboardMetrics.map(({ label }) => label)],
    rows: [
      [label, ...headlineMetrics.map(key => amount(totals[key], totals.states[key].state))],
      ...(rows.length > 1 ? rows.map(row => [row.month, ...headlineMetrics.map(key => amount(row[key], row.metrics[key].state))]) : [])
    ],
    source: { label: "Open Overview", pathname: "/dashboard", query: scope }
  };
}

export async function chatComparison(
  month: string, prior: string, metric: HeadlineMetric, group: ContributionGroup, basis: ComparisonBasis
): Promise<ChatEvidence> {
  const [before, after] = prior === previousMonth(month) ? (await getDashboardData([prior, month])).rows
    : await Promise.all([prior, month].map(async value => (await getDashboardData([value])).rows[0]));
  const result = compareMonths(after, before, metric, basis, group);
  const signed = (paise: number) => formatSignedCurrency(paise / 100);
  const notes = [basis === "same" ? "Accounts with evidence in both months." : "All recorded activity."];
  if (!result.available) notes.push("There is insufficient evidence in at least one month to compare.");
  const unmet = [before, after].filter(row => row.metrics[metric].state !== "Reviewed");
  if (unmet.length) notes.push("Coverage needs review for " + unmet.map(row => row.month).join(" and ") + ".");
  if (basis === "same" && result.omitted.length) {
    notes.push(`${result.omitted.length} source(s) excluded for missing evidence in one or both months.`);
  }
  if (basis === "same" && result.unassigned) notes.push("Adjustments without an account are excluded.");
  if (result.groups.length > limit) notes.push(`Showing the ${limit} largest drivers.`);
  return {
    title: formatMetric(metric) + " · " + prior + " to " + month,
    detail: notes.join(" "),
    columns: ["Group", prior, month, "Change"],
    rows: result.available ? [
      ["Total", formatCurrency(result.priorTotal / 100), formatCurrency(result.currentTotal / 100), signed(result.change)],
      ...result.groups.slice(0, limit).map(row => [
        trim(row.label), formatCurrency(row.prior / 100), formatCurrency(row.current / 100), signed(row.change)
      ])
    ] : [],
    source: { label: prior === previousMonth(month) ? "Open comparison" : "Open later month", pathname: "/dashboard",
      query: { month, compare: prior === previousMonth(month) ? basis : "off", spendGroup: group } }
  };
}

export function chatBreakdown(
  scope: ChatScope, rows: DashboardMonth[], label: string, metric: HeadlineMetric, group: ContributionGroup, match?: string
): ChatEvidence {
  const all = rows.flatMap(row => row.contributions);
  const selected = match
    ? all.filter(row => contributionGroup(row, metric, group).toLowerCase().includes(match.toLowerCase())) : all;
  const groups = rankedGroups(selected, metric, group);
  const amount = groups.reduce((sum, [, paise]) => sum + paise, 0);
  const notes = [`Grouped by ${group === "default" ? "type or category" : group}.`];
  if (match) notes.push(`Labels containing “${match}”.`);
  if (rows.some(row => row.metrics[metric].state !== "Reviewed")) notes.push("Coverage is partial or missing for part of this period.");
  if (groups.length > limit) notes.push(`Showing the ${limit} largest groups.`);
  return {
    title: formatMetric(metric) + " · " + label,
    detail: notes.join(" "),
    columns: ["Group", "Amount"],
    rows: groups.length ? [
      [match ? "Matching total" : "Total", formatCurrency(amount / 100)],
      ...groups.slice(0, limit).map(([name, value]) => [trim(name), formatCurrency(value / 100)])
    ] : [],
    source: { label: "See metric transactions", pathname: "/transactions", query: { ...scope, metric } }
  };
}

export type ChatTransactionFilter = {
  search?: string;
  uncategorized?: boolean;
  sort?: "latest" | "largest" | "smallest";
  min_amount?: number;
  max_amount?: number;
  direction?: "inflow" | "outflow";
  type?: TransactionType;
};

export async function chatTransactions(
  ledger: ReturnType<typeof scopedLedger>, filter: ChatTransactionFilter
): Promise<ChatEvidence> {
  const { search, uncategorized, sort = "latest", min_amount, max_amount, direction, type } = filter;
  const amount = { gte: min_amount, lte: max_amount };
  const order = sort === "largest" ? "desc" : sort === "smallest" ? "asc" : undefined;
  const where = { date: ledger.date,
    ...(search && { AND: ledgerDescriptionFilter(search) }),
    ...(min_amount !== undefined || max_amount !== undefined ? { amount } : {}),
    direction: direction ?? (uncategorized ? "outflow" as const : undefined),
    type: type ?? (uncategorized ? TransactionType.expense : undefined),
    ...(uncategorized && { categoryId: null })
  };
  const [rows, count] = await prisma.$transaction([
    prisma.transaction.findMany({
      where, select: { date: true, amount: true, direction: true, displayName: true, rawDescription: true,
        category: categoryWithParent, account: { select: { name: true } } },
      orderBy: [...(order ? [{ amount: order } as const] : []), { date: "desc" }, { id: "desc" }], take: limit
    }),
    prisma.transaction.count({ where })
  ]);
  return {
    title: uncategorized ? "Uncategorized expenses" : sort === "largest" ? "Largest transactions" : "Ledger transactions",
    detail: `${count} matching ${count === 1 ? "entry" : "entries"} in ${ledger.label}.${count > limit ? ` Showing the ${sort} ${limit}.` : ""}`,
    columns: ["Date", "Description", "Account", "Category", "Amount"],
    rows: rows.map(row => [row.date.toISOString().slice(0, 10), trim(row.displayName ?? row.rawDescription),
      trim(row.account.name),
      trim(categoryLabel(row.category) ?? "Uncategorized"),
      formatSignedCurrency(toPaise(row.amount) / 100 * (row.direction === "inflow" ? 1 : -1))]),
    source: { label: "See matching transactions", pathname: "/transactions", query: {
      ...ledger.ledgerQuery, ...(search && { search }),
      ...(where.type && { type: where.type }), ...(where.direction && { direction: where.direction }),
      ...(min_amount !== undefined && { minAmount: String(min_amount) }), ...(max_amount !== undefined && { maxAmount: String(max_amount) }),
      ...(uncategorized && { uncategorized: "1" })
    } }
  };
}

export async function chatDuplicates(ledger: ReturnType<typeof scopedLedger>, filter: {
  min_amount?: number; only_candidates?: boolean; direction?: "inflow" | "outflow";
}): Promise<ChatEvidence> {
  const { min_amount, only_candidates, direction } = filter;
  const rows = await prisma.transaction.findMany({
    where: { date: ledger.date, direction, ...(min_amount !== undefined && { amount: { gte: min_amount } }) },
    select: {
      date: true, amount: true, direction: true, accountId: true, normalizedDescription: true,
      displayName: true, rawDescription: true, account: { select: { name: true } },
      statementObservations: { select: { statementId: true } }
    },
    orderBy: [{ amount: "desc" }, { date: "desc" }, { id: "desc" }]
  });
  const fingerprint = (row: typeof rows[number]) => buildTransactionFingerprint(row) + "|" + row.direction;
  const groups = new Map<string, number>();
  for (const row of rows) {
    const key = fingerprint(row);
    groups.set(key, (groups.get(key) ?? 0) + 1);
  }
  const repeated = (row: typeof rows[number]) => (groups.get(fingerprint(row)) ?? 1) - 1;
  const matches = only_candidates ? rows.filter(row => repeated(row) > 0) : rows;
  return {
    title: only_candidates ? "Possible duplicate transactions" : "Duplicate check for the largest transactions",
    detail: `Checked ${rows.length} posted ledger entries in ${ledger.label}${min_amount === undefined ? "" : ` at or above ${formatCurrency(min_amount)}`}. ${[...groups.values()].filter(count => count > 1).length} groups share the same account, day, direction, amount and normalized description. These are review candidates. Several statements can link to one ledger entry through import reconciliation. ${matches.length > limit ? `Showing the largest ${limit} ${only_candidates ? "candidates" : "entries"}.` : ""}`.trim(),
    columns: ["Date", "Description", "Account", "Amount", "Other matching rows", "Linked statements"],
    rows: matches.slice(0, limit).map(row => [
      row.date.toISOString().slice(0, 10), trim(row.displayName ?? row.rawDescription), trim(row.account.name),
      formatSignedCurrency(toPaise(row.amount) / 100 * (row.direction === "inflow" ? 1 : -1)),
      String(repeated(row)), String(new Set(row.statementObservations.map(item => item.statementId)).size)
    ]),
    source: { label: "Open ledger for this period", pathname: "/transactions", query: { ...ledger.ledgerQuery,
      ...(min_amount !== undefined && { minAmount: String(min_amount) }), ...(direction && { direction })
    } }
  };
}

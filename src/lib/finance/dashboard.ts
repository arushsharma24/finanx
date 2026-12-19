import { computeContributions, headlineMetrics, toPaise, type Contribution, type HeadlineMetric } from "./contributions";
import { getDashboardCoverage, resolveImportMonth, type SourceEvidence } from "./import-coverage";
import { createMonthPeriod, formatMonthValue, getRecentMonthValues } from "./period";
import { getFinanceSummaryInput } from "./queries";
import { proposalMetrics, purposeQuestion } from "./metric-review";
import { previousMonth } from "./month-comparison";
import { findTypeConflicts, getRepaymentDecisions, getTypeConflicts } from "./type-review";
import { computeMonthlySummary } from "./reporting";
import type { SummaryInput } from "./types";

export function dashboardMonths(view: "history" | "year" | "month", selectedMonth: string, currentMonth: string) {
  if (view === "month") return [selectedMonth];

  const year = selectedMonth.slice(0, 4);
  const end = [year + "-12", currentMonth].sort()[0];
  const count = Number(end.slice(5)) + (view === "history" ? 48 : 0);
  return getRecentMonthValues(count, createMonthPeriod(end).startDate).map(({ value }) => value).reverse();
}

export const dashboardMetrics = [
  { key: "earned", label: "Earned", color: 1 },
  { key: "spent", label: "Spent", color: 2 },
  { key: "invested", label: "Invested", color: 3 }
] as const;

export async function getDashboardData(months: string[]) {
  const first = createMonthPeriod(months[0]);
  const last = createMonthPeriod(months[months.length - 1]);
  const input = await getFinanceSummaryInput({ ...first, endDate: last.endDate });
  const [coverage, repaymentDecisions] = await Promise.all([getDashboardCoverage(months, input.transactions), getRepaymentDecisions()]);
  const byMonth = new Map(months.map((month): [string, SummaryInput] => [month, {
    transactions: [], monthlyAdjustments: [], sharedAdjustments: []
  }]));
  for (const row of input.transactions) byMonth.get(formatMonthValue(row.date))?.transactions.push(row);
  for (const row of input.sharedAdjustments) byMonth.get(formatMonthValue(row.monthStart))?.sharedAdjustments.push(row);
  for (const row of input.monthlyAdjustments) byMonth.get(formatMonthValue(row.monthStart))?.monthlyAdjustments.push(row);

  const current = resolveImportMonth().current;
  const boundaries = months.filter((month, index) =>
    previousMonth(month) !== months[index - 1] || !months[index + 1] || previousMonth(months[index + 1]) !== month);
  const edges = new Map(await Promise.all(boundaries.map(async (month) => [month, await getTypeConflicts(month)] as const)));
  const rows = months.map((month, index) => {
    const data = byMonth.get(month)!;
    const contributions = computeContributions(data);
    const summary = computeMonthlySummary(data, createMonthPeriod(month), contributions);
    const sources = coverage.get(month) ?? [];
    const proposals = edges.get(month) ?? findTypeConflicts([previousMonth(month), month, months[index + 1]].flatMap((key) =>
      byMonth.get(key)?.transactions ?? []), month, repaymentDecisions);
    const proposed = new Set(proposals.flatMap(({ edits }) => edits.map(({ row }) => row.id)));
    const questions = [
      ...data.transactions.flatMap((row) => proposed.has(row.id) ? [] : purposeQuestion(row)?.metrics ?? []),
      ...proposals.flatMap((proposal) => proposalMetrics(proposal, month))
    ];

    const metrics = assessMetricCoverage(sources, contributions, questions, month < current);
    return {
      month, metrics, sources, contributions,
      earned: summary.earnedTotal,
      spent: summary.expenseTotal,
      invested: summary.investmentTotal,
      withdrawn: summary.investmentWithdrawals
    };
  });

  return { input, byMonth, rows };
}

type MetricCoverage = { state: "Reviewed" | "Partial" | "Missing"; gaps: string[]; affected: number; tracked: number };

export function assessMetricCoverage(sources: SourceEvidence[], contributions: Contribution[], questions: HeadlineMetric[], closed: boolean) {
  return Object.fromEntries(headlineMetrics.map((metric) => {
    const required = sources.filter((source) => source.tracked && source.roles.includes(metric));
    const gaps = required.filter((source) => source.status !== "reviewed" && source.status !== "no_activity");
    const affected = questions.filter((key) => key === metric).length;
    const evidence = required.some((source) => source.status !== "missing")
      || contributions.some((row) => row.metric === metric && (row.paise !== 0 || row.source === "summary"));
    const reviewed = closed && required.length > 0 && !gaps.length && !affected;
    const state: "Reviewed" | "Partial" | "Missing" = reviewed ? "Reviewed" : evidence ? "Partial" : "Missing";
    return [metric, { state, gaps: gaps.map(({ name }) => name), affected, tracked: required.length }];
  })) as Record<HeadlineMetric, MetricCoverage>;
}

export type DashboardMonth = Awaited<ReturnType<typeof getDashboardData>>["rows"][number];

export function summarizeDashboard(rows: DashboardMonth[]) {
  const states = Object.fromEntries(headlineMetrics.map((metric) => {
    const reviewed = rows.filter((row) => row.metrics[metric].state === "Reviewed").length;
    const covered = rows.filter((row) => row.metrics[metric].state !== "Missing").length;
    const state: MetricCoverage["state"] = reviewed === rows.length ? "Reviewed" : covered ? "Partial" : "Missing";
    return [metric, { state, reviewed, covered }];
  })) as Record<HeadlineMetric, { state: MetricCoverage["state"]; reviewed: number; covered: number }>;

  return {
    states,
    earned: states.earned.covered ? rows.reduce((total, row) => total + toPaise(row.earned), 0) / 100 : null,
    spent: states.spent.covered ? rows.reduce((total, row) => total + toPaise(row.spent), 0) / 100 : null,
    invested: states.invested.covered ? rows.reduce((total, row) => total + toPaise(row.invested), 0) / 100 : null,
    withdrawn: rows.reduce((total, row) => total + toPaise(row.withdrawn), 0) / 100
  };
}

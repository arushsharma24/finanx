import type { Contribution, HeadlineMetric } from "./contributions";
import { investmentGroup } from "./destinations";
import type { SourceEvidence } from "./import-coverage";
import { isDividendDescription } from "./normalize";
import { createMonthPeriod, formatMonthValue } from "./period";

export type ComparisonBasis = "recorded" | "same";
export type ContributionGroup = "default" | "merchant" | "account";
export const dividendGroup = "Dividends";

export function previousMonth(month: string) {
  const date = createMonthPeriod(month).startDate;
  date.setUTCMonth(date.getUTCMonth() - 1);
  return formatMonthValue(date);
}

export function contributionGroup(row: Contribution, metric: HeadlineMetric, group: ContributionGroup) {
  if (group === "account") return row.account ?? "Manual adjustments";
  if (group === "merchant") return row.merchant ?? "Unknown merchant";
  if (metric === "spent") return row.category ?? (row.source === "summary" ? "Summary adjustment" : "Uncategorized");
  const description = [row.label, row.description].join(" ");
  if (metric === "invested") return investmentGroup(row.destination, description);
  if (row.category?.toLowerCase() === dividendGroup.toLowerCase()
    || isDividendDescription(row.label) || (row.description && isDividendDescription(row.description))) return dividendGroup;
  if (/\b(?:bonus|incentive)\b/i.test(description)) return "Bonus";
  if (/\b(?:salary|payroll)\b/i.test(description)) return "Salary";
  if (/\b(?:interest|int pd)\b/i.test(description)) return "Interest";
  if (/\bupi\b/i.test(description)) return "UPI credits";
  return /\b(?:neft|imps|rtgs|transfer)\b/i.test(description) ? "Bank credits" : "Other income";
}

export function rankedGroups(rows: Contribution[], metric: HeadlineMetric, group: ContributionGroup = "default") {
  const totals = new Map<string, number>();
  for (const row of rows) {
    if (row.metric !== metric || !row.paise) continue;
    const label = contributionGroup(row, metric, group);
    totals.set(label, (totals.get(label) ?? 0) + row.paise);
  }
  return [...totals].sort(([, a], [, b]) => Math.abs(b) - Math.abs(a));
}

type PeriodEvidence = { contributions: Contribution[]; sources: SourceEvidence[] };

export function compareMonths(
  current: PeriodEvidence, prior: PeriodEvidence, metric: HeadlineMetric, basis: ComparisonBasis, group: ContributionGroup = "default"
) {
  function sources(period: PeriodEvidence) {
    const contributing = new Set(period.contributions.filter((row) => row.metric === metric && row.paise !== 0).map((row) => row.accountId));
    return period.sources.filter((source) => (source.tracked && source.roles.includes(metric)) || contributing.has(source.id));
  }
  const currentSources = sources(current);
  const priorSources = sources(prior);
  const relevant = new Map([...priorSources, ...currentSources].map((source) => [source.id, source.name]));
  const currentEvidence = new Set(currentSources.filter((source) => source.status !== "missing").map((source) => source.id));
  const priorEvidence = new Set(priorSources.filter((source) => source.status !== "missing").map((source) => source.id));
  const shared = new Set([...currentEvidence].filter((id) => priorEvidence.has(id)));
  const omitted = [...relevant].filter(([id]) => !shared.has(id)).map(([, name]) => name);

  const rows = (period: PeriodEvidence) => period.contributions.filter((row) => row.metric === metric &&
    (basis === "recorded" || Boolean(row.accountId && shared.has(row.accountId))));
  const nowRows = rows(current);
  const priorRows = rows(prior);
  const hasEvidence = (items: Contribution[], evidence: Set<string>) =>
    items.some((row) => row.paise !== 0 || row.source === "summary") || (basis === "same" ? shared.size > 0 : evidence.size > 0);
  const available = hasEvidence(nowRows, currentEvidence) && hasEvidence(priorRows, priorEvidence);
  const groups = new Map<string, { label: string; current: number; prior: number; change: number }>();
  for (const [side, items] of [["current", nowRows], ["prior", priorRows]] as const) {
    for (const row of items) {
      if (row.paise === 0) continue;
      const label = contributionGroup(row, metric, group);
      const entry = groups.get(label) ?? { label, current: 0, prior: 0, change: 0 };
      entry[side] += row.paise;
      entry.change = entry.current - entry.prior;
      groups.set(label, entry);
    }
  }
  const currentTotal = nowRows.reduce((sum, row) => sum + row.paise, 0);
  const priorTotal = priorRows.reduce((sum, row) => sum + row.paise, 0);
  const missing = (evidence: Set<string>) => [...relevant].filter(([id]) => !evidence.has(id)).map(([, name]) => name);
  return {
    available, currentTotal, priorTotal, change: currentTotal - priorTotal, omitted,
    unassigned: basis === "same" && [...current.contributions, ...prior.contributions].some((row) => row.metric === metric && row.paise && !row.accountId),
    missingCurrent: missing(currentEvidence), missingPrior: missing(priorEvidence),
    coverageDiffers: [...relevant.keys()].some((id) =>
      currentSources.find((source) => source.id === id)?.status !== priorSources.find((source) => source.id === id)?.status),
    groups: [...groups.values()].sort((a, b) => Math.abs(b.change) - Math.abs(a.change) || a.label.localeCompare(b.label))
  };
}

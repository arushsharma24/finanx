import type { Contribution } from "./contributions";
import { categoryParents } from "./reporting";
import type { CategoryRef } from "./types";

type SpendingMonth = {
  month: string;
  metrics: { spent: { state: string } };
  contributions: Contribution[];
};

export function medianPaise(values: number[]) {
  if (!values.length) return null;
  const ordered = [...values].sort((a, b) => a - b);
  const middle = Math.floor(ordered.length / 2);
  return ordered.length % 2 ? ordered[middle] : Math.round((ordered[middle - 1] + ordered[middle]) / 2);
}

function spend(rows: Contribution[]) {
  let actual = 0;
  let oneOff = 0;
  let unlabelled = 0;
  let labelledGross = 0;
  let gross = 0;
  for (const row of rows) {
    if (row.metric !== "spent") continue;
    actual += row.paise;
    if (row.oneOff) oneOff += row.paise;
    if (!row.categoryId) unlabelled += row.paise;
    if (row.paise > 0) {
      gross += row.paise;
      if (row.categoryId) labelledGross += row.paise;
    }
  }
  return { actual, oneOff, recurring: actual - oneOff, unlabelled, sufficientlyLabelled: gross > 0 && labelledGross * 5 >= gross * 4 };
}

function categoryTotals(rows: Contribution[], parents: Map<string, string>) {
  const totals = new Map<string, number>();
  for (const { metric, categoryId, oneOff, paise } of rows) {
    if (metric !== "spent" || oneOff || !categoryId) continue;
    totals.set(categoryId, (totals.get(categoryId) ?? 0) + paise);
    const parent = parents.get(categoryId);
    if (parent) totals.set(parent, (totals.get(parent) ?? 0) + paise);
  }
  return totals;
}

export function spendingPatterns(current: SpendingMonth, history: SpendingMonth[], categories: CategoryRef[] | string[]) {
  const reviewed = history.filter((month) => month.month < current.month && month.metrics.spent.state === "Reviewed")
    .sort((a, b) => b.month.localeCompare(a.month)).slice(0, 12);
  const currentSpend = spend(current.contributions);
  const prior = reviewed.map((month) => ({ month, spend: spend(month.contributions) }));
  const baseline = prior.length >= 3 ? medianPaise(prior.map(({ spend }) => spend.recurring)) : null;
  const categoryBenchmarks = new Map<string, number>();
  if (currentSpend.sufficientlyLabelled) {
    const refs = categories.map((item) => typeof item === "string" ? { id: item } : item);
    const parents = categoryParents(refs);
    const labelledMonths = prior.filter(({ spend }) => spend.sufficientlyLabelled)
      .map(({ month }) => categoryTotals(month.contributions, parents));
    for (const { id } of refs) {
      const amounts = labelledMonths.map((totals) => totals.get(id) ?? 0);
      if (amounts.filter((amount) => amount !== 0).length >= 3) {
        categoryBenchmarks.set(id, medianPaise(amounts)!);
      }
    }
  }
  const largest = current.contributions
    .filter((row) => row.source === "transaction" && row.type === "expense" && row.metric === "spent" && row.paise > 0)
    .sort((a, b) => b.paise - a.paise).slice(0, 5);
  return { ...currentSpend, baseline, categoryBenchmarks, reviewed: reviewed.map(({ month }) => month), largest };
}

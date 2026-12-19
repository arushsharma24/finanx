import type { Contribution } from "./contributions";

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

function spend(rows: Contribution[], categoryId?: string) {
  let actual = 0;
  let oneOff = 0;
  let unlabelled = 0;
  let labelledGross = 0;
  let gross = 0;
  for (const row of rows) {
    if (row.metric !== "spent") continue;
    if (categoryId && row.categoryId !== categoryId) continue;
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

export function spendingPatterns(current: SpendingMonth, history: SpendingMonth[], categoryIds: string[]) {
  const reviewed = history.filter((month) => month.month < current.month && month.metrics.spent.state === "Reviewed")
    .sort((a, b) => b.month.localeCompare(a.month)).slice(0, 12);
  const currentSpend = spend(current.contributions);
  const prior = reviewed.map((month) => ({ month, spend: spend(month.contributions) }));
  const baseline = prior.length >= 3 ? medianPaise(prior.map(({ spend }) => spend.recurring)) : null;
  const categoryBenchmarks = new Map<string, number>();
  if (currentSpend.sufficientlyLabelled) {
    for (const categoryId of categoryIds) {
      const labelledMonths = prior.filter(({ spend }) => spend.sufficientlyLabelled)
        .map(({ month }) => spend(month.contributions, categoryId));
      if (labelledMonths.length >= 3 && labelledMonths.filter(({ recurring }) => recurring !== 0).length >= 3) {
        categoryBenchmarks.set(categoryId, medianPaise(labelledMonths.map(({ recurring }) => recurring))!);
      }
    }
  }
  const largest = current.contributions
    .filter((row) => row.source === "transaction" && row.type === "expense" && row.metric === "spent" && row.paise > 0)
    .sort((a, b) => b.paise - a.paise).slice(0, 5);
  return { ...currentSpend, baseline, categoryBenchmarks, reviewed: reviewed.map(({ month }) => month), largest };
}

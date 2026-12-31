import { headlineMetrics, validTypeForDirection, type HeadlineMetric } from "./contributions";
import { isDividendDescription } from "./normalize";
import { formatMonthValue } from "./period";
import type { TypeProposal } from "./type-review";
import type { SummaryInput } from "./types";

export function purposeQuestion(row: SummaryInput["transactions"][number]): { reason: string; metrics: HeadlineMetric[] } | null {
  if (!validTypeForDirection(row.type, row.direction)) {
    return { reason: "Statement direction conflicts with the recorded type", metrics: row.direction === "inflow" ? ["earned", "spent"] : ["spent", "invested"] };
  }
  if (row.type === "unknown" && row.account.type === "investment") {
    return { reason: "Fund activity needs confirmation as external funding or internal activity", metrics: ["invested"] };
  }
  if (row.type === "unknown") {
    return {
      reason: "Purpose unresolved",
      metrics: row.account.type === "credit_card" ? ["spent"] : row.direction === "outflow" ? ["spent", "invested"] : [...headlineMetrics]
    };
  }
  if (row.type === "income" && !row.typeDecision && /\b(?:upi|imps|neft|rtgs|transfer)\b/i.test(row.normalizedDescription)
    && !/\b(?:salary|payroll|interest|bonus)\b/i.test(row.normalizedDescription)
    && !isDividendDescription(row.normalizedDescription)) {
    return { reason: "Bank transfer recorded as income. Confirm what it was for.", metrics: ["earned"] };
  }
  return null;
}

export function proposalMetrics(proposal: TypeProposal, month: string): HeadlineMetric[] {
  if (proposal.id.startsWith("investment:")) return ["spent", "invested"];
  if (proposal.id.startsWith("direction:")) return purposeQuestion(proposal.edits[0].row)?.metrics ?? [];
  const metrics: HeadlineMetric[] = [];
  if (proposal.repayment && proposal.edits.every(({ row }) => row.type === "transfer")) return [];
  if (!proposal.repayment) metrics.push("spent");
  for (const { row } of proposal.edits) {
    if (formatMonthValue(row.date) !== month) continue;
    if (row.type === "income") metrics.push("earned");
    if (row.type === "expense") metrics.push("spent");
    if (row.type === "unknown") metrics.push(...(purposeQuestion(row)?.metrics ?? []));
    if (row.type === "investment") metrics.push("invested");
  }
  return [...new Set(metrics)];
}

import { Prisma, type TransactionDirection, type TransactionType } from "@prisma/client";

import { categoryLabel } from "./category-paths";
import { formatMonthValue } from "./period";
import type { SummaryInput } from "./types";

export const headlineMetrics = ["earned", "spent", "invested"] as const;
export type HeadlineMetric = (typeof headlineMetrics)[number];
type Metric = HeadlineMetric | "reimbursed";

export type Contribution = {
  source: "transaction" | "summary" | "shared";
  id: string;
  date: Date;
  month: string;
  label: string;
  description?: string;
  receiptId?: string | null;
  accountId?: string | null;
  account?: string;
  card: boolean;
  categoryId?: string | null;
  category?: string;
  merchant?: string | null;
  destination?: string | null;
  type?: TransactionType;
  originalPaise: number;
  direction?: TransactionDirection;
  metric: Metric | null;
  paise: number;
  reason: string;
  decision?: string | null;
  oneOff?: boolean;
};

export function toPaise(value: Prisma.Decimal.Value) {
  const paise = new Prisma.Decimal(value).times(100).toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP).toNumber();
  if (!Number.isSafeInteger(paise)) throw new RangeError("Amount exceeds the supported paise range.");
  return paise;
}

function effect(
  type: TransactionType,
  direction: TransactionDirection,
  amount: number,
  { excluded = false, share, represented = false, summary = false }:
    { excluded?: boolean; share?: number; represented?: boolean; summary?: boolean } = {}
): Pick<Contribution, "metric" | "paise" | "reason"> {
  const inflow = direction === "inflow";
  if (type === "income" && inflow) return { metric: "earned", paise: amount, reason: "Recorded income" };
  if (type === "investment") return { metric: "invested", paise: inflow ? -amount : amount, reason: inflow ? "Investment withdrawal" : "Investment contribution" };
  if (type === "reimbursement") return { metric: "reimbursed", paise: inflow ? amount : -amount, reason: "Reimbursement" };

  if (type === "expense" || type === "refund" || type === "split_settlement" || (summary && type === "adjustment")) {
    if (excluded) return { metric: "spent", paise: 0, reason: "Excluded from spending" };
    if ((type === "expense" && inflow) || (type === "refund" && !inflow)) {
      return { metric: "spent", paise: 0, reason: "Direction conflicts with the recorded type" };
    }
    if (type === "split_settlement" && represented) return { metric: "spent", paise: 0, reason: "Original expense already adjusted" };
    if (type === "refund") return { metric: "spent", paise: -amount, reason: "Refund received" };
    if (type === "split_settlement") return { metric: "spent", paise: inflow ? -amount : amount, reason: inflow ? "Split settlement received" : "Split settlement paid" };
    return { metric: "spent", paise: share ?? amount, reason: share !== undefined ? "Personal share" : "Recorded expense" };
  }

  return {
    metric: type === "income" ? "earned" : null,
    paise: 0,
    reason: type === "transfer" ? "Transfer" : type === "income" ? "Direction conflicts with the recorded type" : "Purpose unresolved"
  };
}

// Keep the bank ledger and coverage on posting dates. A cross-month credit
// contributes only through the original expense, even in a multi-month view.
function reportingTransactions(input: SummaryInput) {
  const rows: SummaryInput["transactions"] = [];
  for (const row of input.transactions) {
    const month = formatMonthValue(row.date);
    if (row.type === "split_settlement" && row.direction === "inflow" && row.settledExpense?.type === "expense"
      && row.settledExpense.date && formatMonthValue(row.settledExpense.date) !== month) continue;
    rows.push(row);
    if (row.type !== "expense") continue;
    for (const credit of row.splitSettlements ?? []) {
      if (formatMonthValue(credit.date) !== month) rows.push({ ...credit, settledExpense: row });
    }
  }
  return rows;
}

export function computeContributions(input: SummaryInput): Contribution[] {
  const transactions = reportingTransactions(input).map((row): Contribution => {
    const original = row.type === "split_settlement" && row.settledExpense?.type === "expense" ? row.settledExpense : null;
    const month = formatMonthValue(row.direction === "inflow" && original?.date ? original.date : row.date);
    const share = row.personalShareAmount != null ? toPaise(row.personalShareAmount) : undefined;
    const amount = toPaise(row.amount);
    const impact = effect(row.type, row.direction, amount, {
      excluded: row.excludeFromSpending, share,
      represented: !!original && (original.excludeFromSpending || original.personalShareAmount != null)
    });
    if (impact.paise && original?.date && month !== formatMonthValue(row.date)) {
      impact.reason = "Split settlement applied to the " + month + " expense";
    }
    return {
      source: "transaction", id: row.id, date: row.date, month,
      label: row.displayName ?? row.rawDescription, description: row.rawDescription, receiptId: row.sourceFileId,
      accountId: row.accountId, account: row.account.name, card: (original?.account.type ?? row.account.type) === "credit_card",
      categoryId: original ? original.categoryId : row.categoryId,
      category: categoryLabel(original ? original.category : row.category),
      merchant: original ? original.merchantName : row.merchantName,
      destination: row.investmentDestination,
      oneOff: row.type === "expense" ? row.isOneOff : original?.isOneOff,
      type: row.type, originalPaise: amount, direction: row.direction, decision: row.typeDecision,
      ...impact
    };
  });
  const summary = input.monthlyAdjustments.filter((row) => row.view === "summary").map((row): Contribution => {
    const amount = toPaise(row.amount);
    return {
      source: "summary", id: row.id, date: row.monthStart, month: formatMonthValue(row.monthStart),
      label: row.label, accountId: row.accountId, card: false, categoryId: row.categoryId,
      destination: row.transactionType === "investment" ? row.label : undefined,
      type: row.transactionType, originalPaise: amount, direction: row.direction,
      ...effect(row.transactionType, row.direction, amount, { summary: true })
    };
  });
  const shared = input.sharedAdjustments.map((row): Contribution => {
    const amount = toPaise(row.amount);
    const increase = row.adjustmentType === "increase_expense";
    return {
      source: "shared", id: row.id, date: row.monthStart, month: formatMonthValue(row.monthStart),
      label: row.description, categoryId: row.categoryId, card: false,
      originalPaise: amount, metric: "spent", paise: increase ? amount : -amount, reason: "Shared expense adjustment"
    };
  });
  return [...transactions, ...summary, ...shared];
}

export function sumContributions(rows: Contribution[]) {
  const totals = { earned: 0, spent: 0, invested: 0, reimbursed: 0 };
  for (const row of rows) {
    if (row.metric) totals[row.metric] += row.paise;
  }
  return totals;
}

export function validTypeForDirection(type: string, direction: TransactionDirection) {
  if (type === "expense") return direction === "outflow";
  if (type === "income" || type === "refund") return direction === "inflow";
  return ["investment", "transfer", "reimbursement", "split_settlement", "adjustment", "unknown"].includes(type);
}

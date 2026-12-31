import { toPaise } from "./contributions";
import { cardReceipt } from "./normalize";
import { scopedPayee } from "./scoped-type-rules";

export const refundWindowMs = 30 * 86_400_000;

type RefundEntry = {
  date: Date | string;
  amount: Parameters<typeof toPaise>[0];
  direction: "inflow" | "outflow";
  rawDescription: string;
  normalizedDescription: string;
  type?: string;
  excludeFromSpending?: boolean;
  key?: string;
};

const excluded = new Set(["transfer", "split_settlement", "reimbursement", "investment", "adjustment"]);

export function possibleRefund(purchase: RefundEntry, credit: RefundEntry) {
  const delay = new Date(credit.date).getTime() - new Date(purchase.date).getTime();
  const amount = toPaise(purchase.amount);
  if (purchase.direction !== "outflow" || credit.direction !== "inflow" ||
    (purchase.type && purchase.type !== "expense") || excluded.has(credit.type ?? "") ||
    cardReceipt.test(credit.normalizedDescription) || delay < 0 || delay > refundWindowMs ||
    purchase.excludeFromSpending || credit.excludeFromSpending || amount <= 0 || amount !== toPaise(credit.amount)) return;

  const refs = new Set(purchase.rawDescription.match(/\b\d{8,}\b/g) ?? []);
  if (credit.rawDescription.match(/\b\d{8,}\b/g)?.some(ref => refs.has(ref))) return "matching reference";
  const payee = scopedPayee(purchase.normalizedDescription);
  const creditedPayee = scopedPayee(credit.normalizedDescription.replace(/\b(?:refund|reversal|chargeback)\b/g, " "));
  if (payee && payee === creditedPayee) return "matching description";
  return "matching amount only";
}

export function statementRefundHints(newRows: (RefundEntry & { date: string; amount: number })[], existingTransactions: RefundEntry[]) {
  const purchases = new Map<number, RefundEntry[]>();
  for (const row of [...existingTransactions, ...newRows]) {
    if (row.direction !== "outflow" || row.type !== "expense") continue;
    const amount = toPaise(row.amount);
    const entries = purchases.get(amount) ?? [];
    entries.push(row);
    purchases.set(amount, entries);
  }
  return newRows.flatMap(credit => {
    if (credit.direction !== "inflow") return [];
    const matches = (purchases.get(toPaise(credit.amount)) ?? []).flatMap(purchase => {
      const evidence = possibleRefund(purchase, credit);
      return evidence ? [{ key: purchase.key, purchase: purchase.rawDescription, date: new Date(purchase.date).toISOString().slice(0, 10), evidence }] : [];
    });
    const stronger = matches.filter(match => match.evidence !== "matching amount only");
    const best = stronger.length ? stronger : matches;
    return best.length ? [{ key: credit.key, credit: credit.rawDescription, date: credit.date.slice(0, 10), amount: credit.amount, matches: best.slice(0, 3), count: best.length }] : [];
  });
}

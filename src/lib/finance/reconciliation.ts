import type { TransactionDirection } from "@prisma/client";

import { toPaise } from "./contributions";
import type { ImportPreviewRow } from "./import";

export type StatementRange = { start: string; end: string };
export type LedgerEvidence = {
  id: string; date: Date; amount: { toString(): string } | number; direction: TransactionDirection;
  normalizedDescription: string; rawDescription: string;
};

export type RowMatch = {
  status: "matched" | "new" | "ambiguous";
  transactionId?: string;
  reason?: "description" | "reference" | "confirmed";
  candidates?: string[];
};

export type Reconciliation = {
  rows: RowMatch[];
  ledgerOnly: string[];
  labels: Record<string, string>;
};

function validDay(value: string) {
  return /^[1-9]\d{3}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;
}

export function statementRange(start: string, end: string): StatementRange | null {
  return validDay(start) && validDay(end) && start <= end ? { start, end } : null;
}

function day(date: Date | string) {
  return typeof date === "string" ? date.slice(0, 10) : date.toISOString().slice(0, 10);
}

export function statementReferences(description: string) {
  return new Set([...description.matchAll(/\b(?:ref(?:erence)?|utr|rrn|arn|txn(?:id)?)\s*(?:no\s*)?([a-z0-9]{8,25})\b/gi)]
    .map((match) => match[1].toLowerCase()).filter((value) => /\d/.test(value)));
}

export function reconcileStatement(
  rows: ImportPreviewRow[], ledger: LedgerEvidence[], range?: StatementRange,
  decisions: Record<number, string> = {},
  observations: { transactionId: string; normalizedDescription: string }[] = []
): Reconciliation {
  const key = (date: Date | string, direction: TransactionDirection, amount: LedgerEvidence["amount"]) =>
    `${day(date)}|${direction}|${toPaise(amount.toString())}`;
  const buckets = new Map<string, LedgerEvidence[]>();
  const descriptions = new Map<string, LedgerEvidence[]>();
  for (const entry of ledger) {
    const base = key(entry.date, entry.direction, entry.amount);
    const matches = buckets.get(base) ?? [];
    matches.push(entry);
    buckets.set(base, matches);
    const exactKey = `${base}|${entry.normalizedDescription}`;
    const exact = descriptions.get(exactKey) ?? [];
    exact.push(entry);
    descriptions.set(exactKey, exact);
  }

  const used = new Set<string>();
  const outcomes = rows.map((row): RowMatch => {
    const entry = descriptions.get(`${key(row.date, row.direction, row.amount)}|${row.normalizedDescription}`)?.shift();
    if (!entry) return { status: "new" };
    used.add(entry.id);
    return { status: "matched", transactionId: entry.id, reason: "description" };
  });
  const labels: Record<string, string> = {};
  const byId = new Map(ledger.map((entry) => [entry.id, entry]));
  const aliases = new Map<string, Set<string>>();
  for (const observation of observations) {
    const entry = byId.get(observation.transactionId);
    if (!entry) continue;
    const alias = `${key(entry.date, entry.direction, entry.amount)}|${observation.normalizedDescription}`;
    const matches = aliases.get(alias) ?? new Set();
    matches.add(entry.id);
    aliases.set(alias, matches);
  }
  rows.forEach((row, index) => {
    if (outcomes[index].status !== "new") return;
    const alias = `${key(row.date, row.direction, row.amount)}|${row.normalizedDescription}`;
    const matches = [...(aliases.get(alias) ?? [])].filter((id) => !used.has(id));
    if (matches.length !== 1) return;
    used.add(matches[0]);
    outcomes[index] = { status: "matched", transactionId: matches[0], reason: "confirmed" };
  });
  rows.forEach((row, index) => {
    if (outcomes[index].status === "matched") return;
    const candidates = (buckets.get(key(row.date, row.direction, row.amount)) ?? []).filter((entry) => !used.has(entry.id));
    const rowRefs = statementReferences(row.normalizedDescription);
    const refMatches = candidates.filter((entry) => [...statementReferences(entry.normalizedDescription)].some((ref) => rowRefs.has(ref)));
    const chosen = candidates.find((entry) => entry.id === decisions[index]);
    // A reference can identify a changed narration only when a single unmatched occurrence on both sides claims it.
    const uniqueReference = refMatches.length === 1 && rows.filter((candidate, i) =>
      outcomes[i].status !== "matched" && key(candidate.date, candidate.direction, candidate.amount) === key(row.date, row.direction, row.amount) &&
      [...statementReferences(refMatches[0].normalizedDescription)].some((ref) => statementReferences(candidate.normalizedDescription).has(ref))).length === 1;
    const match = chosen ?? (uniqueReference && decisions[index] !== "new" ? refMatches[0] : undefined);
    if (match) {
      used.add(match.id);
      outcomes[index] = { status: "matched", transactionId: match.id, reason: chosen ? "confirmed" : "reference" };
    } else if (decisions[index] !== "new" && (decisions[index] || candidates.length > 0)) {
      outcomes[index] = { status: "ambiguous", candidates: candidates.map((entry) => entry.id) };
      for (const entry of candidates) labels[entry.id] = entry.rawDescription;
    }
  });

  const ledgerOnly = range ? ledger.filter((entry) =>
    day(entry.date) >= range.start && day(entry.date) <= range.end && !used.has(entry.id)).map((entry) => {
    labels[entry.id] = entry.rawDescription;
    return entry.id;
  }) : [];
  return { rows: outcomes, ledgerOnly, labels };
}

export function rangeGaps(start: string, end: string, ranges: StatementRange[]) {
  const gaps: StatementRange[] = [];
  const shift = (value: string, days: number) => new Date(Date.parse(value) + days * 86_400_000).toISOString().slice(0, 10);
  let cursor = start;
  for (const range of [...ranges].sort((a, b) => a.start.localeCompare(b.start))) {
    if (range.end < cursor) continue;
    if (range.start > end) break;
    if (range.start > cursor) gaps.push({ start: cursor, end: shift(range.start, -1) });
    cursor = shift(range.end, 1);
    if (cursor > end) break;
  }
  if (cursor <= end) gaps.push({ start: cursor, end });
  return gaps;
}

import type { ScopedTypeRule, TransactionDirection, TransactionType } from "@prisma/client";

import { validTypeForDirection } from "./contributions";

type RuleCandidate = {
  accountId: string;
  direction: TransactionDirection;
  normalizedDescription: string;
  typeDecision?: string | null;
  type: TransactionType;
};

export function scopedPayee(description: string) {
  const parts = description.toLowerCase().split(/\s+/).filter((part) =>
    part.length > 1 && !/^(?:upi|imps|neft|rtgs|ach|nach|inb|payment|paid|received|transfer|ref|dr|cr|debit|credit|to|from|txn|p2p|p2m|\d+|[a-z]{4}0[a-z0-9]{6})$/.test(part));
  // Keep mixed alphanumeric identifiers, which can distinguish mandates and payees.
  return parts.join(" ").length >= 4 ? parts.join(" ") : null;
}

export function matchesScopedPayee(candidate: RuleCandidate, rule: Pick<ScopedTypeRule, "accountId" | "direction" | "payee">) {
  return candidate.accountId === rule.accountId && candidate.direction === rule.direction &&
    scopedPayee(candidate.normalizedDescription) === rule.payee;
}

export function findScopedTypeRule(candidate: RuleCandidate, rules: ScopedTypeRule[]) {
  if (candidate.typeDecision || candidate.type === "transfer") return null;
  return rules.find((rule) => matchesScopedPayee(candidate, rule) && validTypeForDirection(rule.type, candidate.direction)) ?? null;
}

import { MatchType, type CategorizationRule } from "@prisma/client";

import type { NormalizedCandidateTransaction } from "./types";

export function applyCategorizationRules(
  transaction: NormalizedCandidateTransaction & { accountId?: string },
  rules: CategorizationRule[]
) {
  const sortedRules = [...rules]
    .filter((rule) => rule.active)
    .sort((a, b) => a.priority - b.priority);

  for (const rule of sortedRules) {
    if (rule.accountId && transaction.accountId && rule.accountId !== transaction.accountId) {
      continue;
    }

    if (rule.transactionType && rule.transactionType !== transaction.type) {
      continue;
    }

    const haystack = `${transaction.normalizedDescription} ${transaction.merchantName ?? ""}`.trim();
    let matched = false;

    if (rule.matchType === MatchType.contains) {
      matched = haystack.includes(rule.matchText.toLowerCase());
    } else if (rule.matchType === MatchType.exact) {
      matched = haystack === rule.matchText.toLowerCase();
    } else if (rule.matchType === MatchType.regex) {
      matched = new RegExp(rule.matchText, "i").test(haystack);
    }

    if (matched) {
      return {
        categoryId: rule.categoryId,
        subcategory: rule.subcategory ?? null,
        confidence: "high" as const,
        ruleId: rule.id
      };
    }
  }

  return null;
}

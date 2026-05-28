import type { Transaction } from "@prisma/client";

import { normalizeDescription } from "./normalize";

type FingerprintInput = {
  date: Date;
  amount: Transaction["amount"] | number;
  accountId: string;
  normalizedDescription: string;
};

export function buildTransactionFingerprint(input: FingerprintInput) {
  return [
    input.accountId,
    new Date(input.date).toISOString().slice(0, 10),
    Number(input.amount).toFixed(2),
    normalizeDescription(input.normalizedDescription)
  ].join("|");
}

export function detectDuplicate(candidate: FingerprintInput, fingerprints: Set<string>) {
  return fingerprints.has(buildTransactionFingerprint(candidate));
}

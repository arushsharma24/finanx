import { ConfidenceLevel, TransactionDirection, TransactionType } from "@prisma/client";

import type { NormalizedCandidateTransaction } from "./types";

const INVESTMENT_KEYWORDS = ["sip", "zerodha", "indmoney", "mutual fund"];
const TRANSFER_KEYWORDS = ["credit card payment", "cc payment", "autopay", "transfer", "neft", "imps", "upi-self"];
const REIMBURSEMENT_KEYWORDS = ["reimbursement", "expense claim"];
const REFUND_KEYWORDS = ["refund", "reversal", "cashback reversal"];
const INCOME_KEYWORDS = ["salary", "payroll", "bonus"];

export function normalizeDescription(description: string) {
  return description
    .trim()
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function deriveMerchantName(description: string) {
  return description
    .replace(/\d+/g, " ")
    .split(/[/,-]/)[0]
    .trim()
    .slice(0, 80);
}

export function detectTransactionType(input: {
  description: string;
  direction: TransactionDirection;
}) {
  const normalized = normalizeDescription(input.description);

  if (REIMBURSEMENT_KEYWORDS.some((keyword) => normalized.includes(keyword))) {
    return TransactionType.reimbursement;
  }

  if (REFUND_KEYWORDS.some((keyword) => normalized.includes(keyword))) {
    return TransactionType.refund;
  }

  if (INVESTMENT_KEYWORDS.some((keyword) => normalized.includes(keyword))) {
    return TransactionType.investment;
  }

  if (TRANSFER_KEYWORDS.some((keyword) => normalized.includes(keyword))) {
    return TransactionType.transfer;
  }

  if (input.direction === TransactionDirection.inflow) {
    if (INCOME_KEYWORDS.some((keyword) => normalized.includes(keyword))) {
      return TransactionType.income;
    }

    return TransactionType.income;
  }

  return TransactionType.expense;
}

export function normalizeCandidateTransaction(input: {
  date: Date;
  amount: number;
  direction: TransactionDirection;
  rawDescription: string;
}) {
  const normalizedDescription = normalizeDescription(input.rawDescription);
  const type = detectTransactionType({
    description: input.rawDescription,
    direction: input.direction
  });

  const candidate: NormalizedCandidateTransaction = {
    date: input.date,
    amount: Math.abs(input.amount),
    direction: input.direction,
    rawDescription: input.rawDescription,
    merchantName: deriveMerchantName(input.rawDescription),
    normalizedDescription,
    type,
    confidence: type === TransactionType.expense ? ConfidenceLevel.low : ConfidenceLevel.medium
  };

  return candidate;
}

import { AccountType, ConfidenceLevel, TransactionDirection, TransactionType } from "@prisma/client";

import type { NormalizedCandidateTransaction } from "./types";

const INVESTMENTS = /\b(?:sip|zerodha|groww|indmoney|mutual funds?|ppf|nps)\b/;
export const ownTransfer = /\b(?:self (?:transfer|trf)|(?:transfer|trf) (?:to |from )?self|own (?:account|a c) (?:transfer|trf)|upi self|to own account|from own account)\b/i;
export const cardReceipt = /\b(?:autopay thank you|payment (?:received|thank you)|payment on cred|bill payment received)\b/i;
const cardBill = /\b(?:credit card (?:payment|bill|repayment)|cc (?:payment|bill|repayment)|cc [a-z0-9]+ autopay|payment on cred|cred club|card bill payment)\b/i;
const SPLIT_SETTLEMENT = /\b(?:splitwise|split settlement|split reimbursement)\b/;
const REFUNDS = /\b(?:refund|chargeback|reversal|surcharge waiver)\b/;

export function isDividendDescription(description: string) {
  return /\bdividends?\b/i.test(description)
    || (/\bcemtex[\s/-]+dep\b/i.test(description) && /\bdiv\b|(?:fnl|fin|int)div(?=\b|\d)/i.test(description))
    || /\b(?:final|fin|fnl|interim|intm)\s+div\b/i.test(description);
}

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
  accountType?: AccountType;
}) {
  const description = normalizeDescription(input.description);
  const inflow = input.direction === TransactionDirection.inflow;

  const card = input.accountType === AccountType.credit_card;
  if ((card && inflow && cardReceipt.test(description)) ||
    (!card && (ownTransfer.test(description) || cardBill.test(description)) && !/\b(?:fee|charges?|gst)\b/.test(description))) {
    return TransactionType.transfer;
  }
  if (SPLIT_SETTLEMENT.test(description)) return TransactionType.split_settlement;
  if (inflow && REFUNDS.test(description)) return TransactionType.refund;
  if (inflow && !card && isDividendDescription(description)) return TransactionType.income;
  if (input.accountType !== AccountType.credit_card && INVESTMENTS.test(description)) return TransactionType.investment;
  if (inflow && input.accountType === AccountType.credit_card) return TransactionType.unknown;
  if (inflow && /\b(?:reimbursement|expense claim)\b/.test(description)) return TransactionType.reimbursement;
  if (inflow && /\bupi\b/.test(description) && !/\b(?:salary|payroll|interest|bonus)\b/.test(description)) return TransactionType.unknown;
  return inflow ? TransactionType.income : TransactionType.expense;
}

export function normalizeCandidateTransaction(input: {
  date: Date;
  amount: number;
  direction: TransactionDirection;
  rawDescription: string;
  accountType?: AccountType;
}) {
  const normalizedDescription = normalizeDescription(input.rawDescription);
  const type = detectTransactionType({
    description: input.rawDescription,
    direction: input.direction,
    accountType: input.accountType
  });

  const candidate: NormalizedCandidateTransaction = {
    date: input.date,
    amount: Math.abs(input.amount),
    direction: input.direction,
    rawDescription: input.rawDescription,
    merchantName: deriveMerchantName(input.rawDescription),
    normalizedDescription,
    type,
    confidence: (type === TransactionType.expense || type === TransactionType.unknown) ? ConfidenceLevel.low : ConfidenceLevel.medium
  };

  return candidate;
}

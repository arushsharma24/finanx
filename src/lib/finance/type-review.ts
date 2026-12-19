import { createHash } from "node:crypto";

import type { Prisma, TransactionType } from "@prisma/client";

import { prisma } from "@/lib/prisma";

import { computeContributions, sumContributions, toPaise, validTypeForDirection } from "./contributions";
import { createMonthPeriod, formatMonthValue } from "./period";
import { investmentGroup, sources } from "./destinations";
import { cardReceipt, ownTransfer } from "./normalize";
import { statementReferences } from "./reconciliation";
import { matchesScopedPayee, scopedPayee } from "./scoped-type-rules";
import { getFinanceSummaryInput } from "./queries";
import type { SummaryInput, TransactionWithRelations } from "./types";

const bankPayment = /\b(?:credit card|cc payment|cc bill|autopay|cred club|payment on cred|okpayaxis|bbps)\b/i;
const bankRail = /\b(?:upi|neft|imps|rtgs|transfer|trf)\b/i;

function transferReferences(row: TransactionWithRelations) {
  const refs = statementReferences(row.normalizedDescription);
  if (bankRail.test(row.normalizedDescription)) {
    for (const [value] of row.normalizedDescription.matchAll(/\b\d{12}\b/g)) refs.add(value);
  }
  return refs;
}
export const repaymentWindowDays = 3;
const day = 86_400_000;

export type TypeProposal = {
  id: string;
  reason: string;
  repayment?: { bank: TransactionWithRelations; card: TransactionWithRelations; signature: string };
  edits: { row: TransactionWithRelations; type: TransactionType }[];
};

export async function getRepaymentDecisions(db: Prisma.TransactionClient = prisma) {
  const [links, rejected] = await Promise.all([db.repaymentLink.findMany({ select: { bankId: true, cardId: true } }), db.repaymentRejection.findMany()]);
  return {
    linked: new Set(links.flatMap(({ bankId, cardId }) => [bankId, cardId])),
    rejected: new Set(rejected.map(({ signature }) => signature))
  };
}

function repaymentSignature(bank: TransactionWithRelations, card: TransactionWithRelations) {
  return createHash("sha256").update(JSON.stringify([bank, card].map((row) => [
    row.id, row.accountId, row.date, toPaise(row.amount), row.direction, row.normalizedDescription
  ]))).digest("hex");
}

export function findTypeConflicts(transactions: TransactionWithRelations[], month: string, decisions?: Awaited<ReturnType<typeof getRepaymentDecisions>>): TypeProposal[] {
  const eligible = transactions.filter((row) => !decisions?.linked.has(row.id) &&
    (row.type === "transfer" || (!row.typeDecision && ["expense", "income", "unknown"].includes(row.type))));
  const banks = eligible.filter((row) => row.account.type === "bank_account" && row.direction === "outflow");
  const incoming = eligible.filter((row) => row.direction === "inflow" &&
    (row.account.type === "bank_account" || (row.account.type === "credit_card" && cardReceipt.test(row.normalizedDescription))));
  const amounts = new Map(eligible.map((row) => [row.id, toPaise(row.amount)]));
  const refs = new Map(eligible.map((row) => [row.id, transferReferences(row)]));
  const sharesReference = (a: TransactionWithRelations, b: TransactionWithRelations) =>
    [...refs.get(a.id)!].some((ref) => refs.get(b.id)!.has(ref));
  const matched = (bank: TransactionWithRelations, other: TransactionWithRelations) => {
    if (amounts.get(bank.id) !== amounts.get(other.id) ||
      Math.abs(Math.floor(bank.date.getTime() / day) - Math.floor(other.date.getTime() / day)) > repaymentWindowDays) return false;
    if (other.account.type === "credit_card") return bankPayment.test(bank.normalizedDescription) || sharesReference(bank, other);
    if (bank.accountId === other.accountId) return false;
    if (sharesReference(bank, other)) return true;
    if (refs.get(bank.id)!.size && refs.get(other.id)!.size) return false;
    return [bank, other].some((row) => ownTransfer.test(row.normalizedDescription))
      || ([bank, other].some((row) => row.type === "transfer") && [bank, other].every((row) => bankRail.test(row.normalizedDescription)));
  };
  const preferred = (row: TransactionWithRelations, matches: TransactionWithRelations[]) => {
    const withReference = matches.filter((candidate) => sharesReference(row, candidate));
    return withReference.length ? withReference : matches;
  };
  const inMonth = (row: TransactionWithRelations) => formatMonthValue(row.date) === month;
  const proposals: TypeProposal[] = [];

  for (const bank of banks) {
    const candidates = preferred(bank, incoming.filter((card) => matched(bank, card)));
    if (candidates.length !== 1) continue;
    const card = candidates[0];
    if (!inMonth(bank) && !inMonth(card)) continue;
    const matches = preferred(card, banks.filter((candidate) => matched(candidate, card)));
    if (matches.length !== 1 || matches[0].id !== bank.id) continue;
    const signature = repaymentSignature(bank, card);
    if (decisions?.rejected.has(signature)) continue;
    const edits = [bank, card].map((row) => ({ row, type: "transfer" as const }));
    // The existing link stores the outgoing and incoming legs, including bank-to-bank pairs.
    const self = card.account.type === "bank_account";
    proposals.push({
      id: `${self ? "self" : "repayment"}:${bank.id}`, edits, repayment: { bank, card, signature },
      reason: `Possible ${self ? "self-transfer" : "card repayment"} · ${bank.account.name} (${bank.rawDescription}) → ${card.account.name} (${card.rawDescription}). Matching amounts${sharesReference(bank, card) ? " and reference" : " and transfer wording"}.`
    });
  }

  for (const row of transactions) {
    if (!inMonth(row) || row.type === "unknown") continue;
    if (row.type === "expense" && row.direction === "outflow" && /^investments?$/i.test(row.category?.name ?? "")) {
      proposals.push({ id: `investment:${row.id}`, reason: "Expense labelled Investments. Confirm that this was money sent to invest.", edits: [{ row, type: "investment" }] });
    } else if (row.type === "expense" && row.direction === "outflow" && row.account.type === "bank_account"
      && !row.typeDecision && row.confidence !== "manual" && /\b(?:ach|nach|autopay|si)\b/i.test(row.normalizedDescription)
      && investmentGroup(null, row.normalizedDescription) === sources.funds) {
      proposals.push({ id: `investment:${row.id}`, reason: `Possible mutual fund payment · ${row.rawDescription}. Confirm before moving it from Spent to Invested.`, edits: [{ row, type: "investment" }] });
    } else if (!validTypeForDirection(row.type, row.direction)) {
      proposals.push({ id: `direction:${row.id}`, reason: "The statement direction conflicts with the recorded type. Review the purpose.", edits: [{ row, type: "unknown" }] });
    }
  }

  return proposals;
}

export async function getTypeConflicts(month: string, db: Prisma.TransactionClient = prisma) {
  const period = createMonthPeriod(month);
  // Scan far enough past each boundary to check uniqueness for either leg.
  const padding = 2 * repaymentWindowDays * day;
  const date = { gte: new Date(period.startDate.getTime() - padding), lte: new Date(period.endDate.getTime() + padding) };
  const [rows, decisions] = await Promise.all([
    db.transaction.findMany({ where: { date }, include: { account: true, category: true } }),
    getRepaymentDecisions(db)
  ]);
  return findTypeConflicts(rows, month, decisions).sort((a, b) =>
    Math.abs(toPaise(b.edits[0].row.amount)) - Math.abs(toPaise(a.edits[0].row.amount)) || a.id.localeCompare(b.id));
}

export type PreviewSelection =
  | { kind: "conflicts"; ids: string[] }
  | { kind: "transaction"; id: string; type: string; destination?: string; remember?: boolean };

type TypeChange = {
  type: TransactionType;
  typeDecision: string | null;
  investmentDestination: string | null;
  settledExpenseId: string | null;
};

export function projectTypeChanges(input: SummaryInput, edits: Map<string, Pick<TypeChange, "type" | "investmentDestination">>): SummaryInput {
  return {
    ...input,
    transactions: input.transactions.map((row) => {
      const edit = edits.get(row.id);
      const linked = row.settledExpenseId ? edits.get(row.settledExpenseId) : undefined;
      return {
        ...row,
        ...edit,
        splitSettlements: row.splitSettlements?.filter((credit) =>
          !edits.has(credit.id) || edits.get(credit.id)?.type === "split_settlement"),
        settledExpense: edit && edit.type !== "split_settlement" ? null
          : row.settledExpense && linked ? { ...row.settledExpense, type: linked.type } : row.settledExpense
      };
    })
  };
}

export async function getTypePreview(month: string, selection: PreviewSelection, db: Prisma.TransactionClient = prisma) {
  let proposals: TypeProposal[];
  let destination: string | undefined;
  let rule: { accountId: string; direction: TransactionWithRelations["direction"]; payee: string; type: TransactionType } | undefined;
  let exceptions: TransactionWithRelations[] = [];
  if (selection.kind === "transaction") {
    const row = await db.transaction.findUnique({ where: { id: selection.id }, include: { account: true, category: true, bankRepayment: true, cardRepayment: true } });
    if (!row || row.bankRepayment || row.cardRepayment || !validTypeForDirection(selection.type, row.direction)) return null;
    destination = selection.destination?.trim().slice(0, 120);
    const type = selection.type as TransactionType;
    const edits: TypeProposal["edits"] = [{ row, type }];
    if (selection.remember) {
      const payee = scopedPayee(row.normalizedDescription);
      if (!payee || type === "unknown" || type === "split_settlement") return null;
      const existing = await db.scopedTypeRule.findUnique({ where: { accountId_direction_payee: { accountId: row.accountId, direction: row.direction, payee } } });
      if (existing) return null;
      const scope = { accountId: row.accountId, direction: row.direction, payee, type };
      const candidates = await db.transaction.findMany({
        where: { accountId: row.accountId, direction: row.direction, id: { not: row.id } },
        include: { account: true, category: true, bankRepayment: true, cardRepayment: true },
        orderBy: [{ date: "desc" }, { id: "asc" }]
      });
      for (const candidate of candidates.filter((item) => matchesScopedPayee(item, scope))) {
        if (candidate.typeDecision || candidate.confidence === "manual" || candidate.type === "transfer" || candidate.bankRepayment || candidate.cardRepayment) exceptions.push(candidate);
        else edits.push({ row: candidate, type });
      }
      rule = scope;
    }
    proposals = [{ id: row.id, reason: "Manual type decision", edits }];
  } else {
    const ids = new Set(selection.ids);
    proposals = (await getTypeConflicts(month, db)).filter((proposal) => ids.has(proposal.id));
    if (ids.size !== proposals.length) return null;
  }

  const edits = new Map<string, { row: TransactionWithRelations; type: TransactionType; investmentDestination: string | null }>();
  for (const proposal of proposals) {
    for (const { row, type } of proposal.edits) {
      if (edits.has(row.id) && edits.get(row.id)?.type !== type) return null;
      edits.set(row.id, {
        row, type,
        investmentDestination: type === "investment" ? (destination ?? row.investmentDestination) || null : null
      });
    }
  }
  if (!edits.size) return null;

  const linked = await db.transaction.findMany({
    where: { OR: [
      { settledExpenseId: { in: [...edits.keys()] } },
      { splitSettlements: { some: { id: { in: [...edits.keys()] }, direction: "inflow" } } }
    ] },
    select: { date: true }
  });
  const months = [...new Set([month, ...[...edits.values()].map(({ row }) => formatMonthValue(row.date)),
    ...linked.map(({ date }) => formatMonthValue(date))])].sort();
  const effects = await Promise.all(months.map(async (value) => {
    const input = await getFinanceSummaryInput(createMonthPeriod(value), db);
    return {
      month: value,
      before: sumContributions(computeContributions(input)),
      after: sumContributions(computeContributions(projectTypeChanges(input, edits)))
    };
  }));
  const token = createHash("sha256").update(JSON.stringify({
    effects, rule, repayments: proposals.flatMap((proposal) => proposal.repayment?.signature ?? []),
    edits: [...edits.values()].map(({ row, type, investmentDestination }) => [row.id, row.updatedAt, type, investmentDestination])
  })).digest("hex");

  return { proposals, effects, edits, token, rule, exceptions };
}

export function readTypeChange(row: TransactionWithRelations): TypeChange {
  return {
    type: row.type,
    typeDecision: row.typeDecision ?? null,
    investmentDestination: row.investmentDestination ?? null,
    settledExpenseId: row.settledExpenseId
  };
}

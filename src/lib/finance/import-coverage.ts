import { AccountType, ImportStatus } from "@prisma/client";

import { createMonthPeriod, formatMonthValue } from "@/lib/finance/period";
import { prisma } from "@/lib/prisma";
import { parseImportMetadata } from "./import";
import { rangeGaps, statementRange } from "./reconciliation";
import { headlineMetrics, type HeadlineMetric } from "./contributions";
import type { SummaryInput } from "./types";

export const statementAccountTypes: AccountType[] = [AccountType.bank_account, AccountType.credit_card, AccountType.investment];

export function resolveImportMonth(value?: string | null, today = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit"
  }).formatToParts(today);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const current = year + "-" + month;
  const prior = createMonthPeriod(current).startDate;
  prior.setUTCMonth(prior.getUTCMonth() - 1);
  const lastClosed = formatMonthValue(prior);
  const selected = value && /^[1-9][0-9]{3}-(?:0[1-9]|1[0-2])$/.test(value) && value <= current ? value : lastClosed;
  return { selected, current };
}

function coverageStatus(files: { importedAt: Date | null; updatedAt?: Date; rangeStart?: string | null }[], review?: { noActivity: boolean; reviewedAt: Date }): "reviewed" | "unreviewed" | "no_activity" | "missing" {
  const currentReview = review && files.every((file) => {
    const evidenceDate = file.rangeStart ? file.updatedAt : file.importedAt;
    return evidenceDate && evidenceDate <= review.reviewedAt;
  });
  return files.length
    ? currentReview && !review.noActivity ? "reviewed" : "unreviewed"
    : currentReview && review.noActivity ? "no_activity" : "missing";
}

export const defaultCoverageRoles: Partial<Record<AccountType, HeadlineMetric[]>> = {
  bank_account: ["earned", "spent", "invested"],
  credit_card: ["spent"]
};

export function accountCoverageRoles(account: { type: AccountType; coverageRoles: string | null }) {
  if (account.coverageRoles === null) return defaultCoverageRoles[account.type] ?? [];
  return headlineMetrics.filter((metric) => account.coverageRoles?.split(",").includes(metric));
}

export async function getTrackedAccounts() {
  const [accounts, firstTransactions, firstReviews, firstStatements] = await Promise.all([
    prisma.account.findMany({ orderBy: { name: "asc" } }),
    prisma.transaction.groupBy({ by: ["accountId"], _min: { date: true } }),
    prisma.monthImportReview.groupBy({ by: ["accountId"], _min: { month: true } }),
    prisma.statementImport.groupBy({ by: ["sourceAccountId"], where: { importStatus: ImportStatus.imported }, _min: { rangeStart: true } })
  ]);
  const dates = new Map(firstTransactions.map((row) => [row.accountId, row._min.date]));
  const reviews = new Map(firstReviews.map((row) => [row.accountId, row._min.month]));
  const ranges = new Map(firstStatements.map((row) => [row.sourceAccountId, row._min.rangeStart?.slice(0, 7)]));
  return accounts.map((account) => {
    const date = dates.get(account.id);
    const firstEvidence = [date ? formatMonthValue(date) : null, reviews.get(account.id), ranges.get(account.id)].filter(Boolean).sort()[0];
    return {
      ...account, roles: accountCoverageRoles(account),
      first: account.trackedFromMonth ?? firstEvidence ?? resolveImportMonth(null, account.createdAt).current
    };
  });
}

function trackedInMonth(account: Awaited<ReturnType<typeof getTrackedAccounts>>[number], month: string) {
  return month >= account.first && (account.trackedThroughMonth ? month <= account.trackedThroughMonth : account.active);
}

export async function getImportCoverage(month: string) {
  const { startDate, endDate } = createMonthPeriod(month);
  const inMonth = { date: { gte: startDate, lte: endDate } };
  const firstDay = startDate.toISOString().slice(0, 10);
  const lastDay = endDate.toISOString().slice(0, 10);
  const [accounts, statements, reviews] = await Promise.all([
    getTrackedAccounts(),
    prisma.statementImport.findMany({
      where: { importStatus: ImportStatus.imported, OR: [
        { rangeStart: { lte: lastDay }, rangeEnd: { gte: firstDay } },
        { rangeStart: null, transactions: { some: inMonth } }
      ] },
      select: {
        id: true, filename: true, sourceAccountId: true, importedAt: true, updatedAt: true, errorCount: true, rangeStart: true, rangeEnd: true, rawMetadata: true,
        _count: { select: { transactions: { where: inMonth } } }
      },
      orderBy: [{ importedAt: "desc" }, { id: "desc" }]
    }),
    prisma.monthImportReview.findMany({ where: { month } })
  ]);

  return accounts.filter((account) =>
    (statementAccountTypes.includes(account.type) || account.roles.length > 0) &&
    (trackedInMonth(account, month) || (account.active && !account.trackedFromMonth && !account.trackedThroughMonth))
  ).map((account) => {
    const files = statements.filter((statement) => statement.sourceAccountId === account.id).map(({ rawMetadata, ...file }) => {
      const metadata = parseImportMetadata(rawMetadata);
      return { ...file, ledgerOnly: metadata?.reconciliation?.ledgerOnly.length ?? 0, ambiguous: metadata?.reconciliation?.rows.filter(({ status }) => status === "ambiguous").length ?? 0, legacy: !metadata?.reconciliation };
    });
    const cleanRanges = files.flatMap((file) => {
      const range = statementRange(file.rangeStart ?? "", file.rangeEnd ?? "");
      return range && !file.errorCount && !file.ledgerOnly && !file.ambiguous ? [range] : [];
    });
    const gaps = rangeGaps(firstDay, lastDay, cleanRanges);
    const review = reviews.find((candidate) => candidate.accountId === account.id);
    const status = coverageStatus(files, review);
    return { ...account, files, status, gaps, batchReady: status === "unreviewed" && gaps.length === 0,
      canReview: gaps.length === 0 || files.some((file) => file.legacy) || files.some((file) => file.rangeStart) };
  });
}

export type SourceEvidence = {
  id: string; name: string; roles: HeadlineMetric[]; tracked: boolean;
  status: ReturnType<typeof coverageStatus>;
};

export async function getDashboardCoverage(months: string[], transactions: SummaryInput["transactions"]) {
  const start = createMonthPeriod(months[0]).startDate;
  const end = createMonthPeriod(months.at(-1)).endDate;
  const [accounts, reviews, statements] = await Promise.all([
    getTrackedAccounts(),
    prisma.monthImportReview.findMany({ where: { month: { in: months } } }),
    prisma.statementImport.findMany({
      where: { importStatus: ImportStatus.imported, OR: [
        { rangeStart: { lte: end.toISOString().slice(0, 10) }, rangeEnd: { gte: start.toISOString().slice(0, 10) } },
        { rangeStart: null, transactions: { some: { date: { gte: start, lte: end } } } }
      ] },
      select: { id: true, importedAt: true, updatedAt: true, sourceAccountId: true, rangeStart: true, rangeEnd: true }
    })
  ]);
  const byId = new Map(statements.map((file) => [file.id, file]));
  const filesByMonthAccount = new Map<string, Map<string, (typeof statements)[number]>>();
  const recorded = new Set<string>();
  for (const row of transactions) {
    const month = formatMonthValue(row.date);
    recorded.add(month + "/" + row.accountId);
    const file = row.sourceFileId ? byId.get(row.sourceFileId) : undefined;
    if (!file || file.rangeStart) continue;
    const key = month + "/" + file.sourceAccountId;
    const files = filesByMonthAccount.get(key) ?? new Map();
    files.set(file.id, file);
    filesByMonthAccount.set(key, files);
  }
  for (const file of statements) {
    if (!file.rangeStart || !file.rangeEnd) continue;
    for (const month of months) {
      if (month < file.rangeStart.slice(0, 7) || month > file.rangeEnd.slice(0, 7)) continue;
      const key = month + "/" + file.sourceAccountId;
      const files = filesByMonthAccount.get(key) ?? new Map();
      files.set(file.id, file);
      filesByMonthAccount.set(key, files);
    }
  }
  const reviewByMonthAccount = new Map(reviews.map((row) => [row.month + "/" + row.accountId, row]));
  return new Map(months.map((month) => [month, accounts.flatMap((account): SourceEvidence[] => {
    const key = month + "/" + account.id;
    const tracked = trackedInMonth(account, month);
    const files = [...(filesByMonthAccount.get(key)?.values() ?? [])];
    const review = reviewByMonthAccount.get(key);
    if (!tracked && !files.length && !review && !recorded.has(key)) return [];
    let status = coverageStatus(files, review);
    if (recorded.has(key) && status === "no_activity") status = "unreviewed";
    return [{ id: account.id, name: account.name, roles: account.roles, tracked, status }];
  })]));
}

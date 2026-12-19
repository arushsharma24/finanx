import type { Account } from "@prisma/client";

export type StatementAccount = Pick<Account, "id" | "name" | "type" | "last4" | "institution">;
export type StatementAccountMatch = { accountId: string; reason: string };

export function statementFileType(name: string) {
  const extension = name.toLowerCase().split(".").at(-1);
  if (extension === "xls") return "xlsx";
  if (extension === "csv" || extension === "xlsx" || extension === "pdf") return extension;
}

export const maxStatementBytes = 10 * 1024 * 1024 - 64 * 1024;

export function maskedStatementEndings(text: string) {
  return [...new Set(Array.from(text.matchAll(/\b\d{4}(?:[ -]?\d{2})?[ -]?[X*]{2,}(?:[ -]?[X*]{2,})*[ -]?(\d{4})\b/gi), (match) => match[1]))];
}

function words(text: string) {
  return text.replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
    .toLowerCase().split(/[^a-z]+/).filter(Boolean);
}

const generic = new Set(["bank", "account", "credit", "debit", "card", "cards", "cc", "ccs", "statement", "statements"]);

export function suggestStatementAccount(
  name: string,
  accounts: StatementAccount[],
  endings: string[],
  savedLayoutIds: string[]
): StatementAccountMatch | undefined {
  const eligible = accounts.filter((account) => statementFileType(name) !== "pdf" || account.type === "credit_card");
  const filename = name.replace(/\.[^.]+$/, "");
  const tokens = new Set(words(filename));
  const combined = endings.length > 1 || tokens.has("combined") || tokens.has("consolidated");
  const hintedType = tokens.has("rupay") || tokens.has("cc") || tokens.has("ccs") ||
    (tokens.has("credit") && (tokens.has("card") || tokens.has("cards"))) ? "credit_card" : undefined;
  const candidates = hintedType ? eligible.filter((account) => account.type === hintedType) : eligible;
  const issuerNames = new Set(eligible.flatMap((account) => words(account.institution ?? "").filter((word) => !generic.has(word))));
  const issuerMatches = (account: StatementAccount) => words(account.institution ?? "").some((word) => issuerNames.has(word) && tokens.has(word));
  const scoped = candidates.some(issuerMatches) ? candidates.filter(issuerMatches) : candidates;
  const productWords = (account: StatementAccount) => words(account.name).filter((word) => !generic.has(word) && !issuerNames.has(word));

  if (combined) {
    const grouped = scoped.filter((account) => account.type === "credit_card" &&
      words(account.name).some((word) => ["combined", "consolidated", "cards", "ccs"].includes(word)) &&
      (issuerMatches(account) || productWords(account).some((word) => tokens.has(word))));
    if (grouped.length === 1) return { accountId: grouped[0].id, reason: "Combined statement and account name match" };
    return;
  }

  if (endings.length === 1) {
    const matches = eligible.filter((account) => account.last4 === endings[0]);
    if (matches.length === 1) return { accountId: matches[0].id, reason: `Statement number ends in ${endings[0]}` };
    if (matches.length > 1) return;
  }

  const filenameEnding = /(?:statements?|card|acct|account)[ _-]+(\d{4})(?=[ _-]|$)/i.exec(filename)?.[1];
  if (filenameEnding && (!endings.length || endings[0] === filenameEnding)) {
    const matches = scoped.filter((account) => account.last4 === filenameEnding);
    if (matches.length === 1) return { accountId: matches[0].id, reason: `Filename contains account ending ${filenameEnding}` };
  }

  const productMatches = scoped.filter((account) => productWords(account).some((word) => tokens.has(word)));
  if (productMatches.length === 1) return { accountId: productMatches[0].id, reason: "Account name matches filename" };
  if (productMatches.length > 1) return;
  const layoutMatches = scoped.filter((account) => savedLayoutIds.includes(account.id));
  if (layoutMatches.length === 1) return { accountId: layoutMatches[0].id, reason: "Matches this account’s saved column layout" };
  if (scoped.length === 1 && issuerMatches(scoped[0])) return { accountId: scoped[0].id, reason: "Institution matches filename" };
}

export function matchPdfIssuer(issuer: string, accounts: StatementAccount[], endings: string[]): StatementAccountMatch | undefined {
  if (endings.length > 1) return;
  const issuerWords = words(issuer).filter(word => !generic.has(word) && word !== "limited" && word !== "ltd");
  if (!issuerWords.length) return;
  const cards = accounts.filter(account => {
    if (account.type !== "credit_card" || (endings.length && account.last4 !== endings[0])) return false;
    const institution = words(account.institution ?? "");
    return issuerWords.every(word => institution.includes(word));
  });
  if (cards.length === 1) return { accountId: cards[0].id, reason: "Only eligible card matches the PDF issuer" };
}

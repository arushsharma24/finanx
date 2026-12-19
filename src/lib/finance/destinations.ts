export const sources = {
  funds: "Mutual funds / SIP",
  zerodha: "Indian stocks · Zerodha",
  indmoney: "US stocks · INDmoney",
  schwab: "Cisco · Charles Schwab"
} as const;

export type Source = keyof typeof sources;

export function isSource(value: string): value is Source {
  return Object.hasOwn(sources, value);
}

export function isUsd(source: string) {
  return source === "indmoney" || source === "schwab";
}

// These hints only group cash already classified as an investment.
export function investmentGroup(destination: string | null | undefined, description: string) {
  const text = destination || description;
  if (/\bzerodha\b/i.test(text)) return sources.zerodha;
  if (/\bind\s*money\b/i.test(text)) return sources.indmoney;
  if (/\b(?:schwab|cisco|csco)\b/i.test(text)) return sources.schwab;
  if (/\b(?:sip|mutual funds?|mf|ctmotilalm|ppfas|hdfc mu)\b/i.test(text)) return sources.funds;
  if (destination) return destination;
  return /\brfx\b.*\busd/i.test(text) ? "USD remittance · confirm broker" : "Unassigned";
}

import { Prisma, type PortfolioEntry } from "@prisma/client";

import { isUsd } from "./destinations";
import { toPaise } from "./contributions";
import { getOnlineQuotes, marketDay } from "./portfolio-quotes";
import { prisma } from "@/lib/prisma";

export type Activity = Pick<PortfolioEntry, "source" | "instrument" | "action" | "date" | "units" | "price" | "usdInr"> & {
  provider?: string;
  fxDay?: string;
};

export function positionKey(source: string, instrument: string) {
  return source + "/" + instrument.trim().replace(/\s+/g, " ").toUpperCase();
}

export function portfolioAt(entries: Activity[], through: Date) {
  type Position = {
    source: string; instrument: string; units: Prisma.Decimal; quote?: Activity;
    missingUnits: boolean; incompleteHistory: boolean;
  };
  const positions = new Map<string, Position>();
  // Net the whole day before checking for missing opening balances.
  const sorted = entries.filter((entry) => entry.date <= through)
    .sort((a, b) => a.date.getTime() - b.date.getTime() || Number(a.action === "sell") - Number(b.action === "sell"));
  for (const entry of sorted) {
    const { source, instrument, units, action } = entry;
    const key = positionKey(source, instrument);
    const position: Position = positions.get(key) ?? {
      source, instrument, units: new Prisma.Decimal(0), missingUnits: false, incompleteHistory: false
    };
    if (action === "quote") position.quote = entry;
    else if (!units) position.missingUnits = true;
    else {
      position.units = action === "sell" ? position.units.minus(units) : position.units.plus(units);
      if (position.units.lt(0)) position.incompleteHistory = true;
    }
    positions.set(key, position);
  }
  const holdings = [...positions.values()].filter((p) => !p.units.isZero() || p.missingUnits || p.incompleteHistory).map((p) => {
    let issue = p.incompleteHistory ? "Missing earlier purchases" : p.missingUnits ? "Missing units"
      : !p.quote?.price ? "Needs price" : isUsd(p.source) && !p.quote.usdInr ? "Needs USD/INR" : null;
    let paise = null;
    if (!issue && p.quote?.price) {
      const value = p.units.times(p.quote.price).times(p.quote.usdInr ?? 1);
      if (value.times(100).gt(Number.MAX_SAFE_INTEGER)) issue = "Check units and price";
      else paise = toPaise(value);
    }
    return { ...p, issue, paise };
  }).sort((a, b) => (b.paise ?? 0) - (a.paise ?? 0));
  const valued = holdings.filter((holding) => holding.paise !== null);
  return {
    holdings, unpriced: holdings.length - valued.length,
    paise: valued.length ? valued.reduce((sum, holding) => sum + holding.paise!, 0) : null
  };
}

export async function getPortfolio(through: Date) {
  const [entries, allocations] = await Promise.all([
    prisma.portfolioEntry.findMany({
      where: { date: { lte: through } }, orderBy: [{ date: "asc" }, { createdAt: "asc" }],
      include: { transaction: { select: { type: true, direction: true } } }
    }),
    prisma.investmentAllocation.findMany({
      where: { contribution: { type: "investment", direction: "outflow" },
        OR: [{ allottedOn: { lte: through } }, { allottedOn: null, contribution: { date: { lte: through } } }] },
      include: { contribution: { select: { date: true } } }
    })
  ]);
  const manual = allocations.map((a) => ({
    source: "funds", instrument: a.fund, date: a.allottedOn ?? a.contribution.date,
    action: "buy", units: a.units, price: a.nav, usdInr: null, transactionId: a.contributionId, id: a.id
  }));
  const activity = [...entries, ...manual];
  const portfolio = portfolioAt(activity, through);
  const now = new Date();
  const day = through.toISOString().slice(0, 10);
  if (day !== marketDay(now)) return { entries, manual, ...portfolio };

  const holdings = portfolio.holdings.filter((holding) => !holding.missingUnits && !holding.incompleteHistory);
  const prices = await getOnlineQuotes(holdings, day, now);
  const online = holdings.flatMap(({ source, instrument, quote }, index): Activity[] => {
    const price = prices[index];
    if (!price || (quote && quote.date.toISOString().slice(0, 10) >= price.day)) return [];
    if (isUsd(source) && !price.fx && quote?.usdInr) return [];
    return [{
      source, instrument, action: "quote", units: null,
      date: new Date(price.day),
      price: new Prisma.Decimal(price.value),
      usdInr: price.fx ? new Prisma.Decimal(price.fx.value) : null,
      provider: price.provider,
      fxDay: price.fx?.day
    }];
  });
  return { entries, manual, ...(online.length ? portfolioAt([...activity, ...online], through) : portfolio) };
}

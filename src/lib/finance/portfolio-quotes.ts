import { format, isValid, parse } from "date-fns";

import { isUsd } from "./destinations";

type Holding = { source: string; instrument: string };
type DailyValue = { day: string; value: number };
export type OnlineQuote = DailyValue & { provider: "Yahoo Finance" | "AMFI"; fx?: DailyValue };

const indiaTimeZone = "Asia/Kolkata";

export function marketDay(date: Date, timeZone = indiaTimeZone) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone }).format(date);
}

function positive(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

async function fetchDaily(url: string) {
  const response = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0" },
    next: { revalidate: 3600 },
    signal: AbortSignal.timeout(4000)
  });
  if (!response.ok) throw new Error(`Daily quote request failed (${response.status})`);
  return response;
}

function stockTicker({ source, instrument }: Holding) {
  const ticker = instrument.trim().toUpperCase();
  if (source === "zerodha" && /^[A-Z0-9&-]{1,24}(\.(NS|BO))?$/.test(ticker)) {
    return ticker.includes(".") ? ticker : ticker + ".NS";
  }
  if (isUsd(source) && /^[A-Z][A-Z0-9]{0,9}([.-][A-Z])?$/.test(ticker)) {
    return ticker.replace(".", "-");
  }
  return null;
}

type Chart = {
  meta?: {
    currency?: string;
    symbol?: string;
    exchangeTimezoneName?: string;
    regularMarketTime?: number;
    currentTradingPeriod?: { regular?: { start?: number; end?: number } };
  };
  timestamp?: number[];
  indicators?: { quote?: { close?: (number | null)[] }[] };
};

async function stockClose(ticker: string, currency: string, now: Date, through: string): Promise<DailyValue | undefined> {
  const response = await fetchDaily(`https://query2.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?range=1mo&interval=1d`);
  const data: { chart?: { result?: Chart[] } } = await response.json();
  const chart = data.chart?.result?.[0];
  const meta = chart?.meta;
  const closes = chart?.indicators?.quote?.[0]?.close;
  if (meta?.currency !== currency || meta.symbol !== ticker || !meta.exchangeTimezoneName || !closes) return;

  const today = marketDay(now, meta.exchangeTimezoneName);
  const session = meta.currentTradingPeriod?.regular;
  const stamps = chart?.timestamp ?? [];
  for (let i = stamps.length - 1; i >= 0; i--) {
    const stamp = stamps[i];
    const value = closes[i];
    if (!positive(stamp) || !positive(value)) continue;
    const day = marketDay(new Date(stamp * 1000), meta.exchangeTimezoneName);
    if (day > through || day > today) continue;
    if (day === today && (session?.start !== stamp || !positive(session.end) ||
      !positive(meta.regularMarketTime) || meta.regularMarketTime < session.end || now.getTime() < session.end * 1000)) continue;
    return { day, value: Number(value.toFixed(4)) || value };
  }
}

function fundKey(name: string) {
  return name.toUpperCase().replace(/\b(DIRECT|REGULAR) PLAN\b/g, "$1")
    .replace(/\b(GROWTH|IDCW) OPTION\b/g, "$1").replace(/\s*-\s*/g, " ").replace(/\s+/g, " ").trim();
}

async function fundNavs(instruments: string[], through: string) {
  const response = await fetchDaily("https://portal.amfiindia.com/spages/NAVAll.txt");
  const wanted = new Set(instruments.map(fundKey));
  const navs = new Map<string, { code: string; nav: DailyValue } | null>();
  for (const line of (await response.text()).split(/\r?\n/)) {
    const [code, growthIsin, reinvestmentIsin, scheme, ...fields] = line.split(";").map((field) => field.trim());
    if (!/^\d{6}$/.test(code) || !scheme || (fields.length !== 2 && fields.length !== 4)) continue;
    const name = fields.length === 4 ? [scheme, ...fields.slice(0, 2)].filter(Boolean).join(" ") : scheme;
    const keys = [code, growthIsin, reinvestmentIsin, fundKey(name)].filter((key) => wanted.has(key));
    if (!keys.length) continue;
    const [rawValue, rawDay] = fields.slice(-2);
    const value = Number(rawValue);
    const date = parse(rawDay, "dd-MMM-yyyy", new Date(2000, 0, 1));
    if (!positive(value) || !isValid(date)) continue;
    const day = format(date, "yyyy-MM-dd");
    if (day > through) continue;
    for (const key of keys) {
      const match = navs.get(key);
      if (match === null || (match && match.code !== code)) navs.set(key, null);
      else if (!match || day > match.nav.day) navs.set(key, { code, nav: { day, value } });
    }
  }
  return navs;
}

async function usdInr(through: string): Promise<DailyValue | undefined> {
  const response = await fetchDaily("https://api.frankfurter.dev/v2/rate/USD/INR?providers=ecb");
  const data: { date?: string; base?: string; quote?: string; rate?: number } = await response.json();
  if (data.base === "USD" && data.quote === "INR" && data.date && /^\d{4}-\d{2}-\d{2}$/.test(data.date)
    && data.date <= through && positive(data.rate)) {
    return { day: data.date, value: data.rate };
  }
}

export async function getOnlineQuotes(holdings: Holding[], through: string, now: Date) {
  const funds = holdings.filter(({ source }) => source === "funds");
  const navs = funds.length ? fundNavs(funds.map(({ instrument }) => instrument), through).catch(() => undefined) : undefined;
  const fx = holdings.some((holding) => isUsd(holding.source) && stockTicker(holding))
    ? usdInr(through).catch(() => undefined) : undefined;
  const stocks = new Map<string, Promise<DailyValue | undefined>>();

  return Promise.all(holdings.map(async (holding): Promise<OnlineQuote | undefined> => {
    if (holding.source === "funds") {
      const nav = (await navs)?.get(fundKey(holding.instrument))?.nav;
      return nav && { ...nav, provider: "AMFI" };
    }
    const ticker = stockTicker(holding);
    if (!ticker) return;
    const usd = isUsd(holding.source);
    let pending = stocks.get(ticker);
    if (!pending) {
      pending = stockClose(ticker, usd ? "USD" : "INR", now, through).catch(() => undefined);
      stocks.set(ticker, pending);
    }
    const [close, rate] = await Promise.all([pending, usd ? fx : undefined]);
    return close && { ...close, provider: "Yahoo Finance", fx: rate };
  }));
}

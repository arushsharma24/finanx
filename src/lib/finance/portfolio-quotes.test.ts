import { afterEach, expect, it, vi } from "vitest";

import { getOnlineQuotes } from "./portfolio-quotes";

afterEach(() => vi.unstubAllGlobals());

it("shares one daily stock close and FX rate across brokers, ignoring a still-open session", async () => {
  const prior = Date.parse("2026-12-17T14:30:00Z") / 1000;
  const open = Date.parse("2026-12-18T14:30:00Z") / 1000;
  const end = open + 6.5 * 3600;
  let marketTime = end - 1800;
  const chart = () => Response.json({ chart: { result: [{
    meta: {
      currency: "USD", symbol: "CSCO", exchangeTimezoneName: "America/New_York",
      regularMarketTime: marketTime,
      currentTradingPeriod: { regular: { start: open, end } }
    },
    timestamp: [prior, open],
    indicators: { quote: [{ close: [50, 51] }] }
  }] } });
  const fetch = vi.fn(async (url: string) => url.includes("yahoo.com") ? chart() : Response.json({
    base: "USD", quote: "INR", date: "2026-12-18", rate: 92
  }));
  vi.stubGlobal("fetch", fetch);

  const holdings = [{ source: "indmoney", instrument: "csco" }, { source: "schwab", instrument: "CSCO" }];
  const expected = { day: "2026-12-17", value: 50, provider: "Yahoo Finance", fx: { day: "2026-12-18", value: 92 } };
  expect(await getOnlineQuotes(holdings, "2026-12-18", new Date("2026-12-18T18:00:00Z"))).toEqual([expected, expected]);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(await getOnlineQuotes(holdings, "2026-12-18", new Date("2026-12-18T22:00:00Z"))).toEqual([expected, expected]);
  marketTime = end;
  expect(await getOnlineQuotes(holdings, "2026-12-18", new Date("2026-12-18T22:00:00Z"))).toEqual(
    holdings.map(() => ({ ...expected, day: "2026-12-18", value: 51 }))
  );
});

it("matches a fund by exact plan and option or ISIN even when stock quotes fail", async () => {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (!url.includes("amfiindia.com")) return new Response(null, { status: 429 });
    return new Response([
      "123456;INF000000001;-;Example Fund;Direct Plan;Growth Option;25.1234;18-Dec-2026",
      "123457;INF000000002;-;Example Fund;Regular Plan;Growth Option;24.12;18-Dec-2026"
    ].join("\n"));
  }));
  const holdings = [
    { source: "funds", instrument: "Example Fund - Direct Plan - Growth" },
    { source: "funds", instrument: "INF000000002" },
    { source: "funds", instrument: "Example Fund" },
    { source: "zerodha", instrument: "RELIANCE" }
  ];
  expect(await getOnlineQuotes(holdings, "2026-12-20", new Date("2026-12-20T10:00Z"))).toEqual([
    { day: "2026-12-18", value: 25.1234, provider: "AMFI" },
    { day: "2026-12-18", value: 24.12, provider: "AMFI" },
    undefined,
    undefined
  ]);
});

import Link from "next/link";

import { MonthPicker } from "@/components/finance/month-picker";
import { PortfolioSummary, throughDate } from "@/components/finance/portfolio-summary";
import { AppShell } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { isSource, isUsd, sources } from "@/lib/finance/destinations";
import { resolveImportMonth } from "@/lib/finance/import-coverage";
import { createMonthPeriod, formatMonthValue } from "@/lib/finance/period";
import { getPortfolio, positionKey } from "@/lib/finance/portfolio";
import { getMonthOptions } from "@/lib/finance/queries";
import { prisma } from "@/lib/prisma";
import { formatCurrency, formatDateLabel } from "@/lib/utils";

import { removeActivity } from "./actions";
import { ActivityForm } from "./activity-form";

export default async function PortfolioPage({ searchParams }: {
  searchParams: Promise<{ month?: string; source?: string; instrument?: string; holding?: string }>;
}) {
  const params = await searchParams;
  const { selected, current } = resolveImportMonth(params.month);
  const month = params.month ? selected : current;
  const source = typeof params.source === "string" && isSource(params.source) ? params.source : "funds";
  const through = throughDate(month);
  const [portfolio, earliest] = await Promise.all([
    getPortfolio(through), prisma.portfolioEntry.aggregate({ _min: { date: true } })
  ]);
  const first = earliest._min.date ? formatMonthValue(earliest._min.date) : month;
  const options = await getMonthOptions({ selected: first < month ? first : month, current });
  const { holdings, entries, manual } = portfolio;
  const history = [...entries, ...manual].filter((row) => params.holding
    ? positionKey(row.source, row.instrument) === params.holding : formatMonthValue(row.date) === month)
    .sort((a, b) => b.date.getTime() - a.date.getTime());
  return <AppShell pathname="/portfolio">
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Portfolio</h1>
          <p className="mt-2 text-sm text-muted-foreground">Cumulative holdings through {formatDateLabel(through)} · Trade files never change your monthly totals.</p>
          <nav className="mt-2 flex flex-wrap gap-x-4 text-sm font-medium text-primary">
            <Link className="inline-flex min-h-11 items-center underline" href={{ pathname: "/transactions", query: { month, metric: "invested" } }}>Invested · {createMonthPeriod(month).label}</Link>
            {month !== current && <Link className="inline-flex min-h-11 items-center underline" href="/portfolio">Latest portfolio</Link>}
            <a href="#history" className="inline-flex min-h-11 items-center underline">Activity</a>
          </nav>
        </div>
        <MonthPicker month={month} options={options} label="Through month" />
      </div>
      <PortfolioSummary month={month} data={portfolio} />
      <Card className="min-w-0">
        <CardHeader className="p-4 sm:p-6"><CardTitle>Holdings</CardTitle>
          <CardDescription>{month === current
            ? "Values use the latest daily close or fund NAV, with USD holdings converted at the latest daily exchange rate."
            : "Values use the latest saved quote through the selected month."}</CardDescription>
        </CardHeader>
        <CardContent className="px-4 pb-4 sm:px-6 sm:pb-6">
          {holdings.length ? <>
            <ul className="divide-y text-sm md:hidden">
              {holdings.map(({ source, instrument, units, quote, paise, issue }) => {
                const holding = positionKey(source, instrument);
                return (
                  <li className="space-y-2 py-3 first:pt-0" key={holding}>
                    <div className="flex items-baseline justify-between gap-3">
                      <Link className="min-w-0 break-words font-semibold text-primary underline"
                        href={{ pathname: "/portfolio", query: { month, holding }, hash: "history" }}>{instrument}</Link>
                      <span className="shrink-0 font-semibold tabular-nums">{paise === null ? issue : formatCurrency(paise / 100)}</span>
                    </div>
                    <p className="text-xs text-muted-foreground">{isSource(source) && sources[source]}</p>
                    <dl className="grid grid-cols-2 gap-3 tabular-nums">
                      <div><dt className="text-xs text-muted-foreground">Units</dt><dd>{units.toString()}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">Price / NAV</dt><dd>
                        <HoldingQuote quote={quote} source={source} />
                      </dd></div>
                    </dl>
                    <Link className="inline-flex min-h-11 items-center text-primary underline"
                      href={{ pathname: "/portfolio", query: { month, source, instrument }, hash: "import" }}>Update price</Link>
                  </li>
                );
              })}
            </ul>
            <div className="relative hidden overflow-x-auto md:block">
              <table className="w-full whitespace-nowrap text-right text-sm tabular-nums">
                <thead><tr className="border-b"><th scope="col" className="pb-2 text-left">Instrument</th><th scope="col">Units</th><th scope="col">Price / NAV</th><th scope="col">Value in INR</th><th scope="col" aria-label="Actions" /></tr></thead>
                <tbody>{holdings.map(({ source, instrument, units, quote, paise, issue }) => {
                  const holding = positionKey(source, instrument);
                  return <tr key={holding} className="border-b last:border-none">
                    <th scope="row" className="py-3 pr-4 text-left font-normal">
                      <Link className="font-semibold text-primary underline" href={{ pathname: "/portfolio", query: { month, holding }, hash: "history" }}>{instrument}</Link>
                      <p className="text-xs text-muted-foreground">{isSource(source) && sources[source]}</p>
                    </th>
                    <td>{units.toString()}</td>
                    <td className="pl-4"><HoldingQuote quote={quote} source={source} /></td>
                    <td className="pl-4 font-medium">{paise === null ? issue : formatCurrency(paise / 100)}</td>
                    <td className="pl-4"><Link className="text-primary underline" href={{ pathname: "/portfolio", query: { month, source, instrument }, hash: "import" }}>Update price</Link></td>
                  </tr>;
                })}</tbody>
              </table>
            </div>
          </> : <p className="text-sm">No open holdings yet. Add opening units or purchases below.</p>}
        </CardContent>
      </Card>
      <Card id="import" className="scroll-mt-4">
        <CardHeader><CardTitle>Add trades or prices</CardTitle>
          <CardDescription>Use a consistent ticker or scheme name across files. Trades accumulate across months, even when the funding came earlier.</CardDescription>
        </CardHeader>
        <CardContent>
          <ActivityForm key={JSON.stringify([month, source, params.instrument])} initialSource={source} day={through.toISOString().slice(0, 10)} instrument={params.instrument} />
        </CardContent>
      </Card>
      <Card id="history" className="scroll-mt-4">
        <CardHeader>
          <CardTitle>Activity · {params.holding ? history[0]?.instrument : createMonthPeriod(month).label}</CardTitle>
          <CardDescription>{params.holding ? "All activity for this instrument through the selected month" : "Open a holding above to see its full history."}</CardDescription>
          {params.holding && <Link className="text-sm text-primary underline" href={{ pathname: "/portfolio", query: { month }, hash: "history" }}>Back to monthly activity</Link>}
        </CardHeader>
        <CardContent className="divide-y text-sm">
          {!history.length && <p>No activity recorded for this period.</p>}
          {history.map((row) => <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div>
              <p className="font-medium">{row.instrument} · {row.action} {row.units?.toString()} {row.price && `@ ${isUsd(row.source) ? "$" : "₹"}${row.price}`}</p>
              <p className="text-muted-foreground">{formatDateLabel(row.date)} · {isSource(row.source) && sources[row.source]} · {"filename" in row ? row.filename ?? "Manual" : "Fund allocation"}</p>
            </div>
            {row.transactionId ? <Link className="text-primary underline" href={`/transactions/investments/${row.transactionId}`}>
              {"transaction" in row && (row.transaction?.type !== "investment" ||
                row.transaction.direction !== (row.action === "buy" ? "outflow" : "inflow")) ? "Review changed funding" : "Linked cash transaction"}
            </Link> : ["buy", "sell"].includes(row.action) && <Link className="text-primary underline" href={{ pathname: "/transactions", query: { month: formatMonthValue(row.date), metric: "invested" } }}>Find funding</Link>}
            {"filename" in row && <details>
              <summary className="cursor-pointer text-muted-foreground">Remove</summary>
              <form action={removeActivity}><input type="hidden" name="entry" value={row.id} />
                <Button size="sm" variant="outline">Confirm removal</Button>
              </form>
            </details>}
          </div>)}
        </CardContent>
      </Card>
    </div>
  </AppShell>;
}

function HoldingQuote({ quote, source }: {
  quote: Awaited<ReturnType<typeof getPortfolio>>["holdings"][number]["quote"];
  source: string;
}) {
  return quote ? <>
    {isUsd(source) ? "$" : "₹"}{quote.price?.toString()}
    <span className="block text-xs text-muted-foreground">{formatDateLabel(quote.date)} · {quote.provider ?? "Saved quote"}</span>
    {quote.usdInr && <span className="block text-xs text-muted-foreground">
      ₹{quote.usdInr.toString()}/USD{quote.fxDay && ` · ${formatDateLabel(new Date(quote.fxDay))} · Frankfurter`}
    </span>}
  </> : "—";
}

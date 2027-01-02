import Link from "next/link";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { sources } from "@/lib/finance/destinations";
import { createMonthPeriod, formatMonthValue } from "@/lib/finance/period";
import { getPortfolio } from "@/lib/finance/portfolio";
import { formatCurrency, formatDateLabel } from "@/lib/utils";

type Portfolio = Awaited<ReturnType<typeof getPortfolio>>;

export function throughDate(month: string) {
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(new Date());
  return new Date(Math.min(createMonthPeriod(month).endDate.getTime(), Date.parse(today + "T23:59:59Z")));
}

export async function PortfolioSummary({ month, data }: { month: string; data?: Portfolio }) {
  const through = throughDate(month);
  const { holdings, paise, unpriced, entries, manual } = data ?? await getPortfolio(through);
  const sections = Object.entries(sources).map(([source, label], i) => {
    const group = holdings.filter((item) => item.source === source);
    const amount = group.reduce((sum, item) => sum + (item.paise ?? 0), 0);
    const count = [...entries, ...manual].filter((row) => row.source === source && row.action !== "quote" && formatMonthValue(row.date) === month).length;
    return { source, label, amount, count, open: group.length, color: `hsl(var(--chart-${i + 1}))` };
  });
  return <Card>
    <CardHeader className="p-4 sm:p-6">
      <CardTitle>Portfolio · {formatDateLabel(through)}</CardTitle>
      <div className="text-2xl font-bold tabular-nums">{paise === null ? "—" : formatCurrency(paise / 100)}</div>
      <CardDescription>{holdings.length ? `${holdings.length} open positions · ${unpriced ? unpriced + " excluded from this subtotal" : "All priced"}`
        : "Add optional trade files or fund allocations to track your units."}</CardDescription>
    </CardHeader>
    <CardContent className="space-y-3 px-4 pb-4 text-sm sm:px-6 sm:pb-6">
      {!!paise && <div aria-hidden="true" className="flex h-3 overflow-hidden rounded-full">
        {sections.map(({ source, color, amount }) => <div key={source} style={{ backgroundColor: color, width: amount / paise * 100 + "%" }} />)}
      </div>}
      {sections.map(({ source, label, color, count, amount, open }) =>
        <div key={source} className="flex items-baseline justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 self-start rounded-full" style={{ backgroundColor: color }} />
            <div className="min-w-0">
              <Link className="break-words font-medium underline-offset-4 hover:underline" href={{ pathname: "/portfolio", query: { month, source }, hash: "import" }}>{label}</Link>
              <p className="text-xs text-muted-foreground">{count ? count + " entries this month" : "No activity recorded this month"}</p>
            </div>
          </div>
          <span className="shrink-0 tabular-nums">{amount ? formatCurrency(amount / 100) : open ? "Unpriced" : "—"}</span>
        </div>)}
      <div className="flex flex-wrap gap-4 border-t pt-3 font-medium text-primary">
        {!data && <Link className="underline" href={{ pathname: "/portfolio", query: { month } }}>View holdings →</Link>}
        <Link className="underline" href={{ pathname: "/portfolio", query: { month }, hash: "import" }}>Add trades or prices</Link>
      </div>
    </CardContent>
  </Card>;
}

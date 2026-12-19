import Link from "next/link";
import { notFound } from "next/navigation";

import { linkActivity } from "@/app/portfolio/actions";
import { Select } from "@/components/ui/select";
import { isSource, isUsd, sources } from "@/lib/finance/destinations";
import { positionKey } from "@/lib/finance/portfolio";
import { AppShell } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toPaise } from "@/lib/finance/contributions";
import { formatMonthValue } from "@/lib/finance/period";
import { prisma } from "@/lib/prisma";
import { formatCurrency, formatDateLabel } from "@/lib/utils";

import { addInvestmentAllocation, removeInvestmentAllocation } from "./actions";

export default async function InvestmentDetails({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ issue?: string }>;
}) {
  const { id } = await params;
  const [{ issue }, row] = await Promise.all([
    searchParams,
    prisma.transaction.findUnique({ where: { id }, include: { account: true, investmentAllocations: { orderBy: { createdAt: "asc" } } } })
  ]);
  if (!row) notFound();

  const trades = await prisma.portfolioEntry.findMany({
    where: { OR: [{ transactionId: id }, { transactionId: null, action: row.direction === "outflow" ? "buy" : "sell" }] },
    orderBy: { date: "desc" }
  });
  const linked = trades.filter((entry) => entry.transactionId === id);
  const choices = trades.filter((entry) => !entry.transactionId).sort((a, b) =>
    Math.abs(a.date.getTime() - row.date.getTime()) - Math.abs(b.date.getTime() - row.date.getTime()));
  const describe = (item: typeof trades[number]) =>
    [formatDateLabel(item.date), isSource(item.source) && sources[item.source], item.instrument,
      item.action + " " + item.units, item.price && (isUsd(item.source) ? "$" : "₹") + item.price, item.reference].filter(Boolean).join(" · ");
  const contribution = row.type === "investment" && row.direction === "outflow";
  const amount = toPaise(row.amount);
  const allocated = row.investmentAllocations.reduce((total, item) => total + toPaise(item.amount), 0);
  const remaining = amount - allocated;
  const month = formatMonthValue(row.date);

  return (
    <AppShell pathname="/transactions">
      <Card>
        <CardHeader>
          <CardTitle>Investment details · {formatCurrency(amount / 100)}</CardTitle>
          <CardDescription>{row.displayName ?? row.rawDescription} · {row.account.name} · {formatDateLabel(row.date)}</CardDescription>
          <Link className="self-start text-sm text-primary underline" href={{ pathname: "/transactions", query: { month, metric: "invested" } }}>Back to Invested</Link>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-3 text-sm">
            <h2 className="font-bold">Linked trades</h2>
            <p className="text-muted-foreground">Connect one or more trades to the bank entry, even across months. Linking never adds units or changes cash totals.</p>
            {linked.map((item) => <form key={item.id} action={linkActivity} className="flex flex-wrap items-center gap-3">
              <input type="hidden" name="transaction" value={id} /><input type="hidden" name="entry" value={item.id} />
              <Link className="text-primary underline" href={{ pathname: "/portfolio", query: {
                month: formatMonthValue(item.date), holding: positionKey(item.source, item.instrument)
              }, hash: "history" }}>{describe(item)}</Link>
              <Button name="unlink" size="sm" variant="outline">Unlink</Button>
            </form>)}
            {row.type === "investment" && !row.investmentAllocations.length && choices.length > 0 &&
              <form action={linkActivity} className="flex flex-wrap gap-2">
                <input type="hidden" name="transaction" value={id} />
                <Select className="min-w-0 flex-1" name="entry" required aria-label="Unlinked trade" defaultValue="">
                  <option disabled value="">Select a trade · closest dates first</option>
                  {choices.map((item) => <option key={item.id} value={item.id}>{describe(item)}</option>)}
                </Select>
                <Button>Link trade</Button>
              </form>}
            <Link className="text-primary underline" href={{ pathname: "/portfolio", query: { month }, hash: "import" }}>Add portfolio activity</Link>
          </div>
          {contribution && !linked.length && <div className="border-t pt-4 text-sm">
            <h2 className="font-bold">Manual fund allocations</h2>
            <p className="text-muted-foreground">Use only for purchases absent from your trade files. Units here count towards holdings.</p>
          </div>}
          {contribution && !linked.length ? <p className="text-sm tabular-nums">{formatCurrency(amount / 100)} contributed · {formatCurrency(allocated / 100)} allocated · {formatCurrency(remaining / 100)} remaining</p>
            : row.type !== "investment" && <p className="text-sm text-muted-foreground">This row is no longer classified as an investment.</p>}
          {issue && <p role="alert" className="text-sm text-destructive">
            {issue === "amount" ? "Allocation exceeds the remaining contribution."
              : issue === "contribution" ? "This transaction needs to be an investment outflow before adding fund details."
              : "Enter a fund name, a positive amount, and valid optional details."}
          </p>}
          {row.investmentAllocations.length > 0 && <ul className="divide-y">
            {row.investmentAllocations.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-medium">{item.fund} · {formatCurrency(Number(item.amount))}</p>
                  <p className="text-sm text-muted-foreground">
                    {[item.folio && `Folio ${item.folio}`, item.allottedOn && formatDateLabel(item.allottedOn),
                      item.units && `${item.units.toString()} units`, item.nav && `₹${item.nav.toString()} NAV`].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <form action={removeInvestmentAllocation}>
                  <input type="hidden" name="id" value={id} /><input type="hidden" name="allocation" value={item.id} />
                  <Button type="submit" size="sm" variant="outline">Remove allocation</Button>
                </form>
              </li>
            ))}
          </ul>}
          {contribution && !linked.length && remaining > 0 && (
            <form action={addInvestmentAllocation} className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2">
              <input type="hidden" name="id" value={id} />
              <label className="text-sm">Fund or scheme<Input name="fund" required maxLength={120} /></label>
              <label className="text-sm">Allocated amount<Input name="amount" type="number" min="0.01" max={remaining / 100} step="0.01" required /></label>
              <label className="text-sm">Folio<Input name="folio" maxLength={80} /></label>
              <label className="text-sm">Allotment date<Input name="allottedOn" type="date" /></label>
              <label className="text-sm">Units<Input name="units" inputMode="decimal" /></label>
              <label className="text-sm">NAV<Input name="nav" inputMode="decimal" /></label>
              <Button type="submit" className="justify-self-start">Add allocation</Button>
            </form>
          )}
        </CardContent>
      </Card>
    </AppShell>
  );
}

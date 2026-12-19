import Link from "next/link";
import { notFound } from "next/navigation";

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

  const contribution = row.type === "investment" && row.direction === "outflow";
  const amount = toPaise(row.amount);
  const allocated = row.investmentAllocations.reduce((total, item) => total + toPaise(item.amount), 0);
  const remaining = amount - allocated;
  const month = formatMonthValue(row.date);

  return (
    <AppShell pathname="/transactions">
      <Card>
        <CardHeader>
          <CardTitle>Fund allocations</CardTitle>
          <CardDescription>{row.displayName ?? row.rawDescription} · {row.account.name} · {formatDateLabel(row.date)}</CardDescription>
          <Link className="self-start text-sm text-primary underline" href={{ pathname: "/transactions", query: { month, metric: "invested" } }}>Back to Invested</Link>
        </CardHeader>
        <CardContent className="space-y-5">
          {contribution ? <p className="text-sm tabular-nums">{formatCurrency(amount / 100)} contributed · {formatCurrency(allocated / 100)} allocated · {formatCurrency(remaining / 100)} remaining</p>
            : <p className="text-sm text-muted-foreground">The ledger currently classifies this transaction outside investment contributions.</p>}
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
          {contribution && remaining > 0 && (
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

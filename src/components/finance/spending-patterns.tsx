import Link from "next/link";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createMonthPeriod } from "@/lib/finance/period";
import type { spendingPatterns } from "@/lib/finance/spending-patterns";
import { formatCurrency, formatDateLabel, formatSignedCurrency } from "@/lib/utils";

import { OneOffButton } from "./one-off-button";

export function SpendingPatterns({ patterns, month, hasSpend, editable = true }: {
  patterns: ReturnType<typeof spendingPatterns>;
  month: string;
  hasSpend: boolean;
  editable?: boolean;
}) {
  return (
    <Card className="min-w-0">
      <CardHeader className="p-4 sm:p-6">
        <CardTitle>Spending patterns</CardTitle>
        <CardDescription>Compare recorded spending with the months you’ve reviewed.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5 px-4 pb-4 sm:px-6 sm:pb-6">
        <dl className="grid gap-3 sm:grid-cols-3">
          <div><dt className="text-sm text-muted-foreground">Recorded Spent</dt><dd className="font-semibold tabular-nums">{hasSpend ? formatCurrency(patterns.actual / 100) : "—"}</dd></div>
          <div><dt className="text-sm text-muted-foreground">This month excluding one-offs</dt><dd className="font-semibold tabular-nums">{hasSpend ? formatCurrency(patterns.recurring / 100) : "—"}</dd></div>
          <div><dt className="text-sm text-muted-foreground">Typical reviewed month</dt><dd className="font-semibold tabular-nums">{patterns.baseline === null ? "—" : formatCurrency(patterns.baseline / 100)}</dd></div>
        </dl>
        <div className="space-y-1 text-sm text-muted-foreground">
          {patterns.baseline === null
            ? <p>{patterns.reviewed.length} of 3 prior reviewed months needed for a baseline.</p>
            : <>
              {hasSpend && <p>Recorded difference {formatSignedCurrency((patterns.actual - patterns.baseline) / 100)} · excluding one-offs {formatSignedCurrency((patterns.recurring - patterns.baseline) / 100)}.</p>}
              <details><summary className="cursor-pointer">Median of {patterns.reviewed.length} reviewed months excluding one-offs</summary>
                <p>{patterns.reviewed.map((value) => createMonthPeriod(value).label).join(", ")}</p>
              </details>
            </>}
          {hasSpend && <p>One-offs {formatSignedCurrency(patterns.oneOff / 100)} · Uncategorized spending {formatCurrency(patterns.unlabelled / 100)}</p>}
        </div>
        {patterns.largest.length > 0 && <div>
          <h3 className="font-bold">Largest personal purchases</h3>
          <ul className="mt-2 divide-y text-sm">
            {patterns.largest.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <div className="min-w-0 break-words">
                  <Link className="font-medium text-primary underline" href={{ pathname: "/transactions", query: { month, edit: row.id }, hash: "edit-transaction" }}>{row.label}</Link>
                  <p className="text-muted-foreground">{formatDateLabel(row.date)} · {formatCurrency(row.paise / 100)}{row.oneOff ? " · One-off" : ""}</p>
                </div>
                {editable && <OneOffButton id={row.id} marked={row.oneOff} />}
              </li>
            ))}
          </ul>
        </div>}
      </CardContent>
    </Card>
  );
}

import Link from "next/link";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { Contribution } from "@/lib/finance/contributions";
import { contributionGroup, type ContributionGroup } from "@/lib/finance/month-comparison";
import type { CategorySpendRow } from "@/lib/finance/types";
import { cn, formatCurrency } from "@/lib/utils";

export function SpendingBreakdown({ month, compare, group, categories, contributions }: {
  month: string;
  compare: string;
  group: ContributionGroup;
  categories: CategorySpendRow[];
  contributions: Contribution[];
}) {
  const grouped = new Map<string, { card: number; other: number }>();
  if (group !== "default") {
    for (const row of contributions) {
      if (row.metric !== "spent" || !row.paise) continue;
      const label = contributionGroup(row, "spent", group);
      const amounts = grouped.get(label) ?? { card: 0, other: 0 };
      amounts[row.card ? "card" : "other"] += row.paise;
      grouped.set(label, amounts);
    }
  }

  const hasAmount = (row: CategorySpendRow) => row.cardAmount !== 0 || row.otherAmount !== 0;
  const rows = group === "default" ? categories.flatMap((parent) => {
    const details = parent.children?.filter(hasAmount) ?? [];
    if (!details.length && !hasAmount(parent)) return [];
    return [parent, ...details].map((row) => ({
      id: row.categoryId, label: row.categoryName, card: row.cardAmount, other: row.otherAmount, total: row.amount, nested: row !== parent
    }));
  })
    : [...grouped].map(([label, amounts]) => ({
      id: label, label, card: amounts.card / 100, other: amounts.other / 100, total: (amounts.card + amounts.other) / 100, nested: false
    })).sort((a, b) => b.total - a.total);

  return (
    <Card id="where-it-went" className="min-w-0 scroll-mt-3">
      <CardHeader className="p-4 sm:p-6">
        <CardTitle>Where it went</CardTitle>
        {rows.some((row) => row.nested) && <CardDescription>Indented amounts are included in the parent total.</CardDescription>}
        <nav className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-secondary p-1 text-sm font-medium sm:w-fit" aria-label="Spending breakdown">
          {([["default", "Category"], ["merchant", "Merchant"], ["account", "Account"]] as const).map(([key, label]) => (
            <Link key={key} aria-current={group === key ? "page" : undefined}
              className={cn("flex min-h-11 items-center justify-center rounded-md px-2 text-center sm:px-3",
                group === key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
              href={{ pathname: "/dashboard", query: { month, compare, spendGroup: key }, hash: "where-it-went" }}>{label}</Link>
          ))}
        </nav>
      </CardHeader>
      <CardContent className="px-4 pb-4 sm:px-6 sm:pb-6">
        {rows.length ? <>
          <ul className="divide-y text-sm tabular-nums md:hidden">
            {rows.map(({ id, label, card, other, total, nested }) => (
              <li key={id} className={cn("space-y-1.5 py-2.5", nested && "border-l-2 pl-3 text-muted-foreground")}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 break-words font-medium">{label}</span>
                  <span className="shrink-0 font-semibold">{formatCurrency(total)}</span>
                </div>
                <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <div className="flex gap-1.5"><dt>Card</dt><dd>{formatCurrency(card)}</dd></div>
                  <div className="flex gap-1.5"><dt>Other / unknown</dt><dd>{formatCurrency(other)}</dd></div>
                </dl>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm tabular-nums">
              <thead className="border-b text-muted-foreground">
                <tr><th scope="col" className="py-2 text-left">{group === "default" ? "Category" : group === "merchant" ? "Merchant" : "Account"}</th>
                  <th scope="col" className="px-2 text-right">Card</th><th scope="col" className="px-2 text-right">Other / unknown</th><th scope="col" className="text-right">Total</th></tr>
              </thead>
              <tbody className="divide-y">
                {rows.map(({ id, label, card, other, total, nested }) => (
                  <tr key={id} className={nested ? "text-muted-foreground" : "font-medium"}>
                    <th scope="row" className={nested ? "py-1.5 pl-5 pr-2 text-left font-normal" : "py-2 pr-2 text-left font-semibold"}>{label}</th>
                    <td className="whitespace-nowrap px-2 text-right">{formatCurrency(card)}</td><td className="whitespace-nowrap px-2 text-right">{formatCurrency(other)}</td>
                    <td className="whitespace-nowrap text-right">{formatCurrency(total)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </> : <p className="text-sm text-muted-foreground">No spending recorded for this month.</p>}
      </CardContent>
    </Card>
  );
}

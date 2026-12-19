import Link from "next/link";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { Contribution } from "@/lib/finance/contributions";
import { contributionGroup, type ContributionGroup } from "@/lib/finance/month-comparison";
import type { CategorySpendRow } from "@/lib/finance/types";
import { formatCurrency } from "@/lib/utils";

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
    <Card id="where-it-went">
      <CardHeader>
        <CardTitle>Where it went</CardTitle>
        {rows.some((row) => row.nested) && <CardDescription>Indented amounts are included in the parent total.</CardDescription>}
        <nav className="flex flex-wrap gap-4 text-sm text-primary" aria-label="Spending breakdown">
          {([["default", "Category"], ["merchant", "Merchant"], ["account", "Account"]] as const).map(([key, label]) => (
            <Link key={key} className="underline" aria-current={group === key ? "page" : undefined}
              href={{ pathname: "/dashboard", query: { month, compare, spendGroup: key }, hash: "where-it-went" }}>{label}</Link>
          ))}
        </nav>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        {rows.length ? (
          <table className="w-full whitespace-nowrap text-sm tabular-nums">
            <thead className="border-b text-muted-foreground">
              <tr><th scope="col" className="py-2 text-left">{group === "default" ? "Category" : group === "merchant" ? "Merchant" : "Account"}</th>
                <th scope="col" className="px-2 text-right">Card</th><th scope="col" className="px-2 text-right">Other / unknown</th><th scope="col" className="text-right">Total</th></tr>
            </thead>
            <tbody className="divide-y">
              {rows.map(({ id, label, card, other, total, nested }) => (
                <tr key={id} className={nested ? "text-muted-foreground" : "font-medium"}>
                  <th scope="row" className={nested ? "py-1.5 pl-5 pr-2 text-left font-normal" : "py-2 pr-2 text-left font-semibold"}>{label}</th>
                  <td className="px-2 text-right">{formatCurrency(card)}</td><td className="px-2 text-right">{formatCurrency(other)}</td>
                  <td className="text-right">{formatCurrency(total)}</td></tr>
              ))}
            </tbody>
          </table>
        ) : <p className="text-sm text-muted-foreground">No spending recorded for this month.</p>}
      </CardContent>
    </Card>
  );
}

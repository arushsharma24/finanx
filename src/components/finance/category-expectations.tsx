import Link from "next/link";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { CategorySpendRow } from "@/lib/finance/types";
import { formatCurrency, formatSignedCurrency } from "@/lib/utils";

export function CategoryExpectations({ rows, benchmarks, hasSpend, showAll = false }: {
  rows: CategorySpendRow[];
  benchmarks: ReadonlyMap<string, number>;
  hasSpend: boolean;
  showAll?: boolean;
}) {
  const visible = rows.filter((row) => showAll || row.hasExpected || benchmarks.has(row.categoryId));
  return (
    <Card>
      <CardHeader>
        <CardTitle>{showAll ? "Category breakdown" : "Expected vs actual"}</CardTitle>
        <CardDescription>Targets apply to total recorded spending. Typical amounts exclude one-offs.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 overflow-x-auto">
        {visible.length ? (
          <table className="w-full whitespace-nowrap text-sm tabular-nums">
            <thead className="border-b text-muted-foreground">
              <tr><th scope="col" className="py-2 text-left">Category</th><th scope="col" className="px-2 text-right">Actual</th>
                <th scope="col" className="px-2 text-right">Target</th><th scope="col" className="px-2 text-right">Over/under</th><th scope="col" className="text-right">Typical</th></tr>
            </thead>
            <tbody className="divide-y">
              {visible.map((row) => {
                const median = benchmarks.get(row.categoryId);
                return <tr key={row.categoryId}>
                  <th scope="row" className="py-2 pr-2 text-left font-medium">{row.categoryName}</th>
                  <td className="px-2 text-right">{hasSpend ? formatCurrency(row.amount) : "—"}</td>
                  <td className="px-2 text-right">{row.hasExpected ? formatCurrency(row.expectedAmount) : "—"}</td>
                  <td className="px-2 text-right">{row.hasExpected && hasSpend ? formatSignedCurrency(row.difference) : "—"}</td>
                  <td className="text-right">{median === undefined ? "—" : formatCurrency(median / 100)}</td>
                </tr>;
              })}
            </tbody>
          </table>
        ) : <p className="text-sm text-muted-foreground">No category targets or typical amounts for this month.</p>}
        <Link className="inline-block text-sm font-medium text-primary underline" href="/categories">Edit category targets</Link>
      </CardContent>
    </Card>
  );
}

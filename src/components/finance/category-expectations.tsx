import Link from "next/link";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { CategorySpendRow } from "@/lib/finance/types";
import { cn, formatCurrency, formatSignedCurrency } from "@/lib/utils";

export function CategoryExpectations({ rows, benchmarks, hasSpend, showAll = false }: {
  rows: CategorySpendRow[];
  benchmarks: ReadonlyMap<string, number>;
  hasSpend: boolean;
  showAll?: boolean;
}) {
  const relevant = (row: CategorySpendRow) => showAll || row.hasExpected || benchmarks.has(row.categoryId);
  const visible = rows.flatMap((parent) => {
    const details = parent.children?.filter(relevant) ?? [];
    if (!details.length && !relevant(parent)) return [];
    return [{ row: parent, nested: false }, ...details.map((row) => ({ row, nested: true }))];
  }).map(({ row, nested }) => {
    const median = benchmarks.get(row.categoryId);
    return {
      id: row.categoryId, name: row.categoryName, nested,
      actual: hasSpend ? formatCurrency(row.amount) : "—",
      target: row.hasExpected ? formatCurrency(row.expectedAmount) : "—",
      difference: row.hasExpected && hasSpend ? formatSignedCurrency(row.difference) : "—",
      typical: median === undefined ? "—" : formatCurrency(median / 100)
    };
  });
  return (
    <Card className="min-w-0">
      <CardHeader className="p-4 sm:p-6">
        <CardTitle>{showAll ? "Category breakdown" : "Expected vs actual"}</CardTitle>
        <CardDescription>Parent totals include their subcategories. Each target applies to its own row. Typical amounts exclude one-offs.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 px-4 pb-4 sm:px-6 sm:pb-6">
        {visible.length ? <>
          <ul className="divide-y text-sm tabular-nums md:hidden">
            {visible.map(({ id, name, nested, actual, target, difference, typical }) => (
              <li key={id} className={cn("space-y-2 py-3", nested && "border-l-2 pl-3 text-muted-foreground")}>
                <h4 className="break-words font-semibold">{name}</h4>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-2">
                  {([["Actual", actual], ["Target", target], ["Over / under", difference], ["Typical", typical]] as const).map(([label, amount]) => (
                    <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd>{amount}</dd></div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm tabular-nums">
              <thead className="border-b text-muted-foreground">
                <tr><th scope="col" className="py-2 text-left">Category</th><th scope="col" className="px-2 text-right">Actual</th>
                  <th scope="col" className="px-2 text-right">Target</th><th scope="col" className="px-2 text-right">Over/under</th><th scope="col" className="text-right">Typical</th></tr>
              </thead>
              <tbody className="divide-y">
                {visible.map(({ id, name, nested, actual, target, difference, typical }) => (
                  <tr key={id} className={nested ? "text-muted-foreground" : "font-medium"}>
                    <th scope="row" className={nested ? "py-1.5 pl-5 pr-2 text-left font-normal" : "py-2 pr-2 text-left font-semibold"}>{name}</th>
                    <td className="whitespace-nowrap px-2 text-right">{actual}</td><td className="whitespace-nowrap px-2 text-right">{target}</td>
                    <td className="whitespace-nowrap px-2 text-right">{difference}</td><td className="whitespace-nowrap text-right">{typical}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </> : <p className="text-sm text-muted-foreground">No category targets or typical amounts for this month.</p>}
        <Link className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline" href="/categories">Edit category targets</Link>
      </CardContent>
    </Card>
  );
}

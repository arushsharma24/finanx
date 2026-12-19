import { categoryLabel } from "@/lib/finance/category-paths";
import { Prisma } from "@prisma/client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createMonthPeriod, formatMonthValue } from "@/lib/finance/period";
import type { getTransactionList } from "@/lib/finance/queries";
import { formatCurrency, toTitleCase } from "@/lib/utils";

type LedgerRow = Awaited<ReturnType<typeof getTransactionList>>["totals"][number];

export const ledgerGroups = {
  account: "Account",
  category: "Category",
  type: "Type",
  month: "Month"
};

function groupFor(row: LedgerRow, group: string) {
  switch (group) {
    case "account":
      return { id: row.accountId, label: row.account.name };
    case "category":
      return { id: row.categoryId ?? "", label: categoryLabel(row.category) ?? "Uncategorized" };
    case "type":
      return { id: row.type, label: toTitleCase(row.type) };
    case "month": {
      const month = formatMonthValue(row.date);
      return { id: month, label: createMonthPeriod(month).label };
    }
  }
}

function emptyTotals() {
  return { count: 0, inflow: new Prisma.Decimal(0), outflow: new Prisma.Decimal(0) };
}

function addRow(totals: ReturnType<typeof emptyTotals>, row: LedgerRow) {
  totals.count += 1;
  totals[row.direction] = totals[row.direction].plus(row.amount);
}

function totalsValues(totals: ReturnType<typeof emptyTotals>) {
  return [
    totals.count.toLocaleString("en-IN"),
    formatCurrency(totals.inflow.toNumber()),
    formatCurrency(totals.outflow.toNumber()),
    formatCurrency(totals.inflow.minus(totals.outflow).toNumber())
  ];
}

const columns = ["Transactions", "Inflow", "Outflow", "Net"];

export function TransactionTotals({ transactions, group }: { transactions: LedgerRow[]; group: string }) {
  const totals = emptyTotals();
  const groups = new Map<string, { label: string; totals: ReturnType<typeof emptyTotals> }>();
  for (const row of transactions) {
    addRow(totals, row);
    const key = groupFor(row, group);
    if (!key) continue;
    const bucket = groups.get(key.id) ?? { label: key.label, totals: emptyTotals() };
    addRow(bucket.totals, row);
    groups.set(key.id, bucket);
  }

  const groupedRows = [...groups].sort(([leftId, left], [rightId, right]) =>
    group === "month" ? rightId.localeCompare(leftId) : left.label.localeCompare(right.label)
  );
  const values = totalsValues(totals);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Filtered totals</CardTitle>
        <CardDescription>Ledger amounts for all matching transactions. Net is inflow minus outflow.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {columns.map((column, index) => (
            <div className="rounded-md border bg-muted/30 p-3" key={column}>
              <dt className="text-sm font-medium text-muted-foreground">{column}</dt>
              <dd className="mt-1 break-words text-lg font-semibold tabular-nums">{values[index]}</dd>
            </div>
          ))}
        </dl>
        {groupedRows.length > 0 && (
          <div className="overflow-x-auto rounded-md border">
            <table aria-label="Grouped transaction totals" className="w-full divide-y divide-border text-sm">
              <thead className="bg-secondary/50">
                <tr>
                  <th scope="col" className="px-4 py-3 text-left">{ledgerGroups[group as keyof typeof ledgerGroups]}</th>
                  {columns.map((column) => <th scope="col" className="px-4 py-3 text-right" key={column}>{column}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {groupedRows.map(([id, bucket]) => (
                  <tr key={id}>
                    <th scope="row" className="px-4 py-2 text-left font-medium">{bucket.label}</th>
                    {totalsValues(bucket.totals).map((value, index) => (
                      <td className="whitespace-nowrap px-4 py-2 text-right tabular-nums" key={columns[index]}>{value}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

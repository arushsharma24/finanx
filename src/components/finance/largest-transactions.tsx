import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { categoryLabel } from "@/lib/finance/category-paths";
import type { getLargestTransactions } from "@/lib/finance/queries";
import { formatCurrency, formatDateLabel, toTitleCase } from "@/lib/utils";

export function LargestTransactions({ transactions, showCategory = false }: {
  transactions: Awaited<ReturnType<typeof getLargestTransactions>>;
  showCategory?: boolean;
}) {
  const rows = transactions.map((transaction) => ({
    id: transaction.id,
    date: formatDateLabel(transaction.date),
    label: transaction.displayName ?? transaction.rawDescription,
    category: categoryLabel(transaction.category) ?? "Uncategorized",
    type: toTitleCase(transaction.type),
    amount: formatCurrency(Number(transaction.amount))
  }));

  return (
    <Card id="largest-transactions" className="min-w-0 scroll-mt-3">
      <CardHeader className="p-4 sm:p-6"><CardTitle>Largest transactions</CardTitle></CardHeader>
      <CardContent className="px-4 pb-4 sm:px-6 sm:pb-6">
        {rows.length ? <>
          <ul className="divide-y text-sm md:hidden">
            {rows.map(({ id, date, label, category, type, amount }) => (
              <li className="flex items-start justify-between gap-3 py-3 first:pt-0" key={id}>
                <div className="min-w-0 space-y-1 break-words">
                  <p className="font-medium">{label}</p>
                  <p className="text-xs text-muted-foreground">{date} · {type}{showCategory && ` · ${category}`}</p>
                </div>
                <span className="shrink-0 font-semibold tabular-nums">{amount}</span>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full divide-y text-sm">
              <thead className="bg-secondary/50">
                <tr>
                  <th scope="col" className="px-3 py-3 text-left">Date</th>
                  <th scope="col" className="px-3 py-3 text-left">Description</th>
                  {showCategory && <th scope="col" className="px-3 py-3 text-left">Category</th>}
                  <th scope="col" className="px-3 py-3 text-left">Type</th>
                  <th scope="col" className="px-3 py-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map(({ id, date, label, category, type, amount }) => (
                  <tr key={id}>
                    <td className="whitespace-nowrap px-3 py-3">{date}</td>
                    <th scope="row" className="px-3 py-3 text-left font-medium [overflow-wrap:anywhere]">{label}</th>
                    {showCategory && <td className="px-3 py-3">{category}</td>}
                    <td className="px-3 py-3">{type}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">{amount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </> : <p className="text-sm text-muted-foreground">No spending or investment transactions recorded for this month.</p>}
      </CardContent>
    </Card>
  );
}

import { categoriesForType, categoryLabel, typedCategoryOptions } from "@/lib/finance/category-paths";
import Link from "next/link";
import { categorizationQueueWhere } from "@/lib/finance/categorization-queue";
import { CategorizeQueue } from "@/components/finance/categorize-queue";
import { AppShell } from "@/components/layout/app-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMonthValue } from "@/lib/finance/period";
import { getRelatedTransactions } from "@/lib/finance/related-transactions";
import { formatCurrency, formatDateLabel } from "@/lib/utils";
import { prisma } from "@/lib/prisma";

async function getQueueTransaction(id?: string) {
  const include = { account: true, category: true } as const;
  const selected = id ? await prisma.transaction.findFirst({
    where: { ...categorizationQueueWhere, id }, include
  }) : null;
  return selected ?? prisma.transaction.findFirst({
    where: categorizationQueueWhere,
    include,
    orderBy: [{ date: "asc" }, { createdAt: "asc" }, { id: "asc" }]
  });
}

export default async function CategorizePage({ searchParams }: { searchParams: Promise<{ transaction?: string }> }) {
  const params = await searchParams;
  const [transaction, categories, queueCount] = await Promise.all([
    getQueueTransaction(typeof params.transaction === "string" ? params.transaction : undefined),
    prisma.category.findMany({
      where: { active: true },
      orderBy: [{ expectedMonthlyAmount: "desc" }, { name: "asc" }]
    }),
    prisma.transaction.count({ where: categorizationQueueWhere })
  ]);

  const related = transaction ? await getRelatedTransactions(transaction) : [];

  return (
    <AppShell pathname="/categorize">
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Simple categorization queue</CardTitle>
              <Link className="text-sm font-medium text-primary underline" href="/categorize/assistant">AI category assistant</Link>
            <CardDescription>{queueCount} transactions still need attention. Choose a category or review the transaction type in Transactions.</CardDescription>
          </CardHeader>
          <CardContent>
            {transaction ? (
              <CategorizeQueue
                key={transaction.id}
                canSkip={queueCount > 1}
                categories={categoriesForType(typedCategoryOptions(categories), transaction.type)}
                transaction={{
                  id: transaction.id,
                  date: transaction.date,
                  amount: Number(transaction.amount),
                  rawDescription: transaction.rawDescription,
                  displayName: transaction.displayName,
                  notes: transaction.notes,
                  accountName: transaction.account.name,
                  categoryId: transaction.categoryId
                }}
              />
            ) : (
              <p className="text-sm text-muted-foreground">Everything in the queue is categorized right now.</p>
            )}
          </CardContent>
        </Card>
        {transaction && (
          <Card>
            <CardHeader>
              <CardTitle>Related transactions</CardTitle>
              <CardDescription>Compare possible matches before choosing a category.</CardDescription>
            </CardHeader>
            <CardContent>
              {related.length ? (
                <ul className="divide-y">
                  {related.map((item) => (
                    <li className="flex flex-wrap items-start justify-between gap-2 py-3" key={item.id}>
                      <div className="min-w-0">
                        <Link
                          className="break-words font-semibold text-primary hover:underline"
                          href={{ pathname: "/transactions", query: { month: formatMonthValue(item.date), edit: item.id }, hash: "edit-transaction" }}
                        >
                          {item.displayName ?? item.rawDescription}
                        </Link>
                        <p className="text-sm text-muted-foreground">
                          {formatDateLabel(item.date)} · {item.account.name} · {categoryLabel(item.category) ?? "Uncategorized"}
                        </p>
                      </div>
                      <div className="sm:text-right">
                        <p className="font-semibold tabular-nums">{item.direction === "inflow" ? "+" : "−"}{formatCurrency(item.amount)}</p>
                        <p className="text-sm text-muted-foreground">{item.reason}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-muted-foreground">No related transactions found.</p>}
            </CardContent>
          </Card>
        )}
      </div>
    </AppShell>
  );
}

import { CategorizeQueue } from "@/components/finance/categorize-queue";
import { AppShell } from "@/components/layout/app-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { prisma } from "@/lib/prisma";

export default async function CategorizePage() {
  const [transaction, categories, queueCount] = await Promise.all([
    prisma.transaction.findFirst({
      where: {
        OR: [{ categoryId: null }, { confidence: { in: ["low", "medium"] } }],
        type: { in: ["expense", "unknown", "refund"] }
      },
      include: {
        account: true,
        category: true
      },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }]
    }),
    prisma.category.findMany({
      where: { active: true },
      orderBy: { expectedMonthlyAmount: "desc" },
      take: 12
    }),
    prisma.transaction.count({
      where: {
        OR: [{ categoryId: null }, { confidence: { in: ["low", "medium"] } }]
      }
    })
  ]);

  return (
    <AppShell pathname="/categorize">
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Simple categorization queue</CardTitle>
            <CardDescription>{queueCount} transactions still need attention. The wheel stays deferred, but the action model is ready for it later.</CardDescription>
          </CardHeader>
          <CardContent>
            {transaction ? (
              <CategorizeQueue
                categories={categories.map((category) => ({ id: category.id, name: category.name }))}
                transaction={{
                  id: transaction.id,
                  date: transaction.date,
                  amount: Number(transaction.amount),
                  rawDescription: transaction.rawDescription,
                  accountName: transaction.account.name,
                  categoryName: transaction.category?.name ?? null
                }}
              />
            ) : (
              <p className="text-sm text-muted-foreground">Everything in the queue is categorized right now.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn, formatCurrency } from "@/lib/utils";

export function TopMerchants({ topMerchants }: { topMerchants: { merchant: string; amount: number }[] }) {
  const merchants = topMerchants.slice(0, 8);
  const max = Math.max(1, ...merchants.map(({ amount }) => Math.abs(amount)));

  return (
    <Card className="min-w-0">
      <CardHeader className="p-4 sm:p-6">
        <CardTitle>Top merchants</CardTitle>
        <CardDescription>Largest merchant totals for the selected month.</CardDescription>
      </CardHeader>
      <CardContent className="px-4 pb-4 sm:px-6 sm:pb-6">
        {merchants.length ? (
          <ol className="space-y-4 text-sm">
            {merchants.map(({ merchant, amount }) => (
              <li className="space-y-1.5" key={merchant}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 break-words font-medium">{merchant}</span>
                  <span className="shrink-0 font-semibold tabular-nums">{formatCurrency(amount)}</span>
                </div>
                <div aria-hidden="true" className="h-1.5 rounded-full bg-secondary">
                  <div className={cn("h-full rounded-full", amount < 0 ? "bg-muted-foreground" : "bg-[hsl(var(--chart-2))]")}
                    style={{ width: Math.abs(amount) / max * 100 + "%" }} />
                </div>
              </li>
            ))}
          </ol>
        ) : <p className="text-sm text-muted-foreground">No merchant spending recorded for this month.</p>}
      </CardContent>
    </Card>
  );
}

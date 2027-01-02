import Link from "next/link";

import type { HeadlineMetric } from "@/lib/finance/contributions";
import { dashboardMetrics } from "@/lib/finance/dashboard";
import { dividendGroup } from "@/lib/finance/month-comparison";
import { formatCurrency } from "@/lib/utils";

export function RankedBreakdown({ groups, metric, query, compact = false }: {
  groups: [string, number][];
  metric: HeadlineMetric;
  query: Record<string, string | undefined>;
  compact?: boolean;
}) {
  const max = Math.abs(groups[0]?.[1] ?? 0) || 1;
  const color = dashboardMetrics.find((item) => item.key === metric)?.color;
  const visible = groups.slice(0, compact ? 3 : 5);
  if (compact && metric === "earned") {
    const dividends = groups.slice(3).find(([label]) => label === dividendGroup);
    if (dividends) visible.push(dividends);
  }
  const list = (rows: typeof groups) => rows.map(([label, paise]) => (
    <Link key={label} className="group flex min-h-11 min-w-0 flex-col justify-center gap-1 py-1.5 md:min-h-0"
      href={{ pathname: "/transactions", query: { ...query, metric, bucket: label }, hash: "activity" }}>
      <span className="flex items-baseline justify-between gap-2">
        <span className="min-w-0 break-words group-hover:underline">{label}</span>
        <span className="shrink-0 font-medium tabular-nums">{formatCurrency(paise / 100)}</span>
      </span>
      <span className="block h-1.5 overflow-hidden rounded-full bg-muted-foreground/10">
        <span className="block h-full rounded-full" style={{ width: Math.abs(paise) / max * 100 + "%",
          backgroundColor: paise < 0 ? "hsl(var(--muted-foreground))" : `hsl(var(--chart-${color}))` }} />
      </span>
    </Link>
  ));
  return <div className={compact ? "text-xs" : "text-sm"}>
    {list(visible)}
    {!compact && groups.length > 5 && <details>
      <summary className="mt-2 cursor-pointer font-medium text-primary">Show {groups.length - 5} more</summary>
      {list(groups.slice(5))}
    </details>}
  </div>;
}

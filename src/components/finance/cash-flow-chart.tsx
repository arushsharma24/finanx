"use client";

import { Bar, BarChart, CartesianGrid, Cell, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { formatCurrency } from "@/lib/utils";

const series = [
  { key: "earned", name: "Earned", color: 1 },
  { key: "spent", name: "Spent", color: 2 },
  { key: "invested", name: "Invested", color: 3 }
] as const;
const compact = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 });

export function CashFlowChart({ rows }: {
  rows: { label: string; earned: number | null; spent: number | null; invested: number | null; states: Record<"earned" | "spent" | "invested", { state: string }> }[];
}) {
  return (
    <div className="h-56 min-w-0 sm:h-72" role="img" aria-label="Recorded cash flow by period. Exact values and coverage are listed below.">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barGap={1}>
          <CartesianGrid stroke="hsl(var(--border))" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="label" stroke="hsl(var(--muted-foreground))" tick={{ fontSize: 11 }} tickFormatter={(label: string) => /^\d/.test(label) ? label : label.slice(0, 3)} interval="preserveStartEnd" />
          <YAxis width={40} stroke="hsl(var(--muted-foreground))" tick={{ fontSize: 11 }} tickFormatter={(value) => compact.format(value)} />
          <Tooltip formatter={(value: number) => formatCurrency(value)}
            contentStyle={{ background: "hsl(var(--popover))", borderColor: "hsl(var(--border))" }}
            itemStyle={{ color: "hsl(var(--popover-foreground))" }} />
          <Legend iconSize={10} wrapperStyle={{ fontSize: 12 }} />
          {series.map(({ key, name, color }) => (
            <Bar key={key} dataKey={key} name={name} fill={`hsl(var(--chart-${color}))`} radius={[4, 4, 0, 0]} isAnimationActive={false}>
              {rows.map((row) => <Cell key={row.label} fillOpacity={(row.states[key].state === "Reviewed") ? 1 : 0.45} />)}
            </Bar>
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

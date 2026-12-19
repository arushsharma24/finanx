"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency } from "@/lib/utils";

const CHART_COLORS = [1, 2, 4, 3, 5].map((index) => "hsl(var(--chart-" + index + "))");
const tooltipStyle = { background: "hsl(var(--popover))", borderColor: "hsl(var(--border))", color: "hsl(var(--popover-foreground))" };
const axisColor = "hsl(var(--muted-foreground))";

export function DashboardCharts({
  topMerchants
}: {
  topMerchants: Array<{ merchant: string; amount: number }>;
}) {
  return (
      <Card>
        <CardHeader>
          <CardTitle>Top merchants</CardTitle>
          <CardDescription>Largest merchant totals for the selected month.</CardDescription>
        </CardHeader>
        <CardContent className="h-80">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={topMerchants.slice(0, 8)} layout="vertical" margin={{ left: 20 }}>
              <CartesianGrid stroke="hsl(var(--border))" strokeDasharray="3 3" horizontal={false} />
              <XAxis stroke={axisColor} type="number" tickFormatter={(value) => `${Math.round(Number(value) / 1000)}k`} />
              <YAxis stroke={axisColor} type="category" dataKey="merchant" width={130} tick={{ fontSize: 12 }} />
              <Tooltip contentStyle={tooltipStyle} itemStyle={{ color: tooltipStyle.color }} formatter={(value: number) => formatCurrency(value)} />
              <Bar dataKey="amount" fill={CHART_COLORS[1]} radius={[0, 10, 10, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
  );
}

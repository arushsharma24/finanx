"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency } from "@/lib/utils";

const CHART_COLORS = ["#0f766e", "#f97316", "#2563eb", "#65a30d", "#db2777", "#7c3aed", "#0ea5e9"];

export function DashboardCharts({
  categorySpend,
  expectedVsActual,
  trend,
  topMerchants
}: {
  categorySpend: Array<{ categoryName: string; amount: number }>;
  expectedVsActual: Array<{ categoryName: string; amount: number; expectedAmount: number }>;
  trend: Array<{ month: string; income: number; expenses: number; investments: number }>;
  topMerchants: Array<{ merchant: string; amount: number }>;
}) {
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Category mix</CardTitle>
          <CardDescription>Expenses only, excluding investments and transfers.</CardDescription>
        </CardHeader>
        <CardContent className="h-80">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={categorySpend} dataKey="amount" nameKey="categoryName" outerRadius={110}>
                {categorySpend.map((entry, index) => (
                  <Cell key={entry.categoryName} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip formatter={(value: number) => formatCurrency(value)} />
            </PieChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Expected vs actual</CardTitle>
          <CardDescription>Where spending deviated from expected monthly burn.</CardDescription>
        </CardHeader>
        <CardContent className="h-80">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={expectedVsActual.slice(0, 8)}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="categoryName" tick={{ fontSize: 12 }} interval={0} angle={-15} textAnchor="end" height={70} />
              <YAxis tickFormatter={(value) => `${Math.round(Number(value) / 1000)}k`} />
              <Tooltip formatter={(value: number) => formatCurrency(value)} />
              <Legend />
              <Bar dataKey="expectedAmount" fill="#cbd5e1" name="Expected" radius={[10, 10, 0, 0]} />
              <Bar dataKey="amount" fill="#0f766e" name="Actual" radius={[10, 10, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Month-over-month trend</CardTitle>
          <CardDescription>Income, expenses, and investments over time.</CardDescription>
        </CardHeader>
        <CardContent className="h-80">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={trend}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="month" tick={{ fontSize: 12 }} />
              <YAxis tickFormatter={(value) => `${Math.round(Number(value) / 1000)}k`} />
              <Tooltip formatter={(value: number) => formatCurrency(value)} />
              <Legend />
              <Bar dataKey="income" fill="#0f766e" radius={[10, 10, 0, 0]} />
              <Bar dataKey="expenses" fill="#f97316" radius={[10, 10, 0, 0]} />
              <Bar dataKey="investments" fill="#2563eb" radius={[10, 10, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Top merchants</CardTitle>
          <CardDescription>Largest merchant totals for the selected month.</CardDescription>
        </CardHeader>
        <CardContent className="h-80">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={topMerchants} layout="vertical" margin={{ left: 20 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} />
              <XAxis type="number" tickFormatter={(value) => `${Math.round(Number(value) / 1000)}k`} />
              <YAxis type="category" dataKey="merchant" width={130} tick={{ fontSize: 12 }} />
              <Tooltip formatter={(value: number) => formatCurrency(value)} />
              <Bar dataKey="amount" fill="#f97316" radius={[0, 10, 10, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
    </div>
  );
}

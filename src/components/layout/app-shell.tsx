import type { Route } from "next";
import Link from "next/link";
import { BarChart3, FolderInput, LayoutDashboard, ListTodo, Receipt, Shapes, Tags, WalletCards } from "lucide-react";

import { cn } from "@/lib/utils";

const navigation = [
  { href: "/dashboard" as Route, label: "Dashboard", icon: LayoutDashboard },
  { href: "/transactions" as Route, label: "Transactions", icon: Receipt },
  { href: "/import" as Route, label: "Import", icon: FolderInput },
  { href: "/categorize" as Route, label: "Categorize", icon: Shapes },
  { href: "/rules" as Route, label: "Rules", icon: Tags },
  { href: "/accounts" as Route, label: "Accounts", icon: WalletCards },
  { href: "/categories" as Route, label: "Categories", icon: ListTodo },
  { href: "/reports/monthly" as Route, label: "Monthly Report", icon: BarChart3 }
];

export function AppShell({
  pathname,
  children
}: {
  pathname: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto flex min-h-screen w-full max-w-7xl gap-6 px-4 py-6 lg:px-6">
      <aside className="hidden w-72 shrink-0 rounded-[2rem] border bg-card/80 p-5 shadow-cockpit lg:block">
        <div className="mb-8">
          <p className="text-sm font-medium uppercase tracking-[0.25em] text-primary">Finanx</p>
          <h1 className="mt-2 text-2xl font-semibold">Personal finance cockpit</h1>
          <p className="mt-2 text-sm text-muted-foreground">Built for salary-cycle clarity, not generic bookkeeping.</p>
        </div>
        <nav className="space-y-2">
          {navigation.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                className={cn(
                  "flex items-center gap-3 rounded-2xl px-4 py-3 text-sm transition-colors",
                  active ? "bg-primary text-primary-foreground" : "hover:bg-secondary"
                )}
                href={item.href}
                key={item.href}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </aside>
      <main className="flex-1 rounded-[2rem] border bg-white/80 p-4 shadow-cockpit backdrop-blur md:p-6">{children}</main>
    </div>
  );
}

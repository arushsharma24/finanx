import type { Route } from "next";
import Image from "next/image";
import Link from "next/link";
import { ChartPie, BarChart3, FolderInput, LayoutDashboard, ListTodo, MessageSquare, Receipt, Settings, Shapes, Tags, WalletCards } from "lucide-react";

import { cn } from "@/lib/utils";

const navigation = [
  { href: "/dashboard" as Route, label: "Overview", icon: LayoutDashboard },
  { href: "/chat" as Route, label: "Chat", icon: MessageSquare },
  { href: "/portfolio" as Route, label: "Portfolio", icon: ChartPie },
  { href: "/transactions" as Route, label: "Transactions", icon: Receipt },
  { href: "/import" as Route, label: "Import", icon: FolderInput },
  { href: "/review" as Route, label: "Review", icon: Shapes },
  { href: "/rules" as Route, label: "Rules", icon: Tags },
  { href: "/accounts" as Route, label: "Accounts", icon: WalletCards },
  { href: "/categories" as Route, label: "Categories", icon: ListTodo },
  { href: "/reports/monthly" as Route, label: "Monthly Report", icon: BarChart3 },
  { href: "/settings" as Route, label: "Settings", icon: Settings }
];

export function AppShell({
  pathname,
  children
}: {
  pathname: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto flex min-h-screen w-full max-w-[1920px] flex-col gap-4 lg:flex-row lg:gap-6 px-4 py-6 lg:px-6">
      <aside className="shrink-0 rounded-lg border bg-card p-4 lg:w-64 lg:p-5">
        <Link href="/dashboard" className="mb-4 flex items-center gap-3 lg:mb-8">
          <Image src="/finanx-mark.svg" alt="" width={32} height={32} />
          <p className="text-sm font-medium uppercase tracking-[0.25em] text-primary">Finanx</p>
        </Link>
        <nav aria-label="Main navigation" className="flex flex-wrap gap-1 lg:block lg:space-y-2">
          {navigation.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                className={cn(
                  "flex items-center gap-3 rounded-md px-4 py-3 text-[15px] font-medium transition-colors",
                  active ? "bg-primary text-primary-foreground" : "hover:bg-secondary"
                )}
                aria-current={active ? "page" : undefined}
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
      <main className="min-w-0 flex-1 px-0 py-2 lg:px-2">{children}</main>
    </div>
  );
}

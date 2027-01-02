import type { Route } from "next";
import Image from "next/image";
import Link from "next/link";
import { ChartPie, BarChart3, FolderInput, LayoutDashboard, ListTodo, MessageSquare, Receipt, Settings, Shapes, Tags, WalletCards } from "lucide-react";

import { cn } from "@/lib/utils";
import { MobileNavigation } from "./mobile-navigation";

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
  const logo = (
    <Link href="/dashboard" className="flex min-h-11 items-center gap-3">
      <Image src="/finanx-mark.svg" alt="" width={32} height={32} />
      <span className="text-sm font-medium uppercase tracking-[0.25em] text-primary">Finanx</span>
    </Link>
  );
  const links = navigation.map((item) => {
    const Icon = item.icon;
    const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
    return (
      <Link
        className={cn(
          "flex min-h-11 items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors lg:gap-3 lg:px-4 lg:py-3 lg:text-[15px]",
          active ? "bg-primary text-primary-foreground" : "hover:bg-secondary"
        )}
        aria-current={active ? "page" : undefined}
        href={item.href}
        key={item.href}
      >
        <Icon aria-hidden="true" className="size-4 shrink-0" />
        {item.label}
      </Link>
    );
  });
  return (
    <div className="mx-auto flex min-h-screen w-full max-w-[1920px] flex-col gap-3 px-3 pb-6 pt-2 sm:px-4 lg:flex-row lg:gap-6 lg:px-6 lg:py-6">
      <header className="sticky top-0 z-20 -mx-3 border-b bg-background px-3 py-2 sm:-mx-4 sm:px-4 lg:hidden">
        <div className="relative flex items-center justify-between">
          {logo}
          <MobileNavigation>{links}</MobileNavigation>
        </div>
      </header>
      <aside className="hidden w-64 shrink-0 rounded-lg border bg-card p-5 lg:block">
        <div className="mb-8">{logo}</div>
        <nav aria-label="Main navigation" className="space-y-2">
          {links}
        </nav>
      </aside>
      <main className="min-w-0 flex-1 lg:px-2 lg:py-2">{children}</main>
    </div>
  );
}

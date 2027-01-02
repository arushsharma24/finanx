import { cookies } from "next/headers";
import Link from "next/link";

import { AppShell } from "@/components/layout/app-shell";
import { Card } from "@/components/ui/card";
import { profileCookie } from "@/lib/ai/profiles";
import { availableProfiles } from "@/lib/ai/server-profiles";
import { suggestionPage } from "@/lib/finance/categorization-queue";
import { categoryLabel, categoryOptions, categoryTypeWhere, categoryWithParent } from "@/lib/finance/category-paths";
import { prisma } from "@/lib/prisma";
import { formatCurrency, formatDateLabel } from "@/lib/utils";
import { Assistant } from "./assistant";

type Params = { after?: string; archived?: string; saved?: string };

export default async function AssistantPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const archived = params.archived === "1";
  const after = typeof params.after === "string" ? params.after : "";
  const { where } = suggestionPage(archived, "");
  const [rows, categories, count, jar] = await Promise.all([
    prisma.transaction.findMany({
      ...suggestionPage(archived, after),
      select: {
        id: true, date: true, updatedAt: true, displayName: true, rawDescription: true, notes: true,
        amount: true, account: { select: { name: true } }, category: categoryWithParent
      }
    }),
    prisma.category.findMany({ where: { active: true, ...categoryTypeWhere("expense") }, select: { id: true, name: true, parentCategoryId: true } }),
    prisma.transaction.count({ where }), cookies()
  ]);
  const profiles = await availableProfiles(jar.get(profileCookie)?.value);
  return (
    <AppShell pathname="/review">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold">Category assistant</h1>
            <p className="text-sm text-muted-foreground">{count} eligible expenses · Newest first</p>
          </div>
          <nav className="flex flex-wrap gap-4 text-sm font-medium text-primary">
            <Link className="underline" href="/categorize">Manual queue</Link>
            <Link className="underline" href={archived ? "/categorize/assistant" : "/categorize/assistant?archived=1"}>
              {archived ? "All eligible expenses" : "Archived labels only"}
            </Link>
          </nav>
        </div>
        {archived && <p className="text-sm">Showing expenses with archived labels. Manual decisions stay untouched.</p>}
        {params.saved && /^[1-5]$/.test(params.saved) && <p role="status" className="font-medium text-primary">Applied {params.saved} category {params.saved === "1" ? "change" : "changes"}.</p>}
        {rows.length ? (
          <Assistant key={rows.map(row => row.id + row.updatedAt.toISOString()).join(",")} archived={archived}
            profiles={profiles} categories={categoryOptions(categories)}
            rows={rows.map(row => ({
              id: row.id, updatedAt: row.updatedAt.toISOString(), description: row.rawDescription, label: row.displayName,
              notes: row.notes, current: categoryLabel(row.category), amount: formatCurrency(Number(row.amount)),
              detail: formatDateLabel(row.date) + " · " + row.account.name
            }))} />
        ) : (
          <Card className="space-y-3 p-6">
            <p>{count ? "End of this pass. Skipped expenses are still available." : "No eligible expenses left in this view."}</p>
            {after && count > 0 && <Link className="text-primary underline" href={archived ? "/categorize/assistant?archived=1" : "/categorize/assistant"}>Return to skipped expenses</Link>}
          </Card>
        )}
      </div>
    </AppShell>
  );
}

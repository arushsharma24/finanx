import { ChevronLeft } from "lucide-react";
import Link from "next/link";

import { AppShell } from "@/components/layout/app-shell";
import { categoryPaths } from "@/lib/finance/category-paths";
import { prisma } from "@/lib/prisma";

import { Playground } from "./playground";

export default async function PlaygroundPage() {
  const categories = await prisma.category.findMany({
    where: { active: true },
    select: { id: true, name: true, parentCategoryId: true },
    orderBy: { name: "asc" }
  });
  const current = categoryPaths(categories).map(({ name, path }) => ({ name, path }));
  return (
    <AppShell pathname="/settings/playground">
      <div className="space-y-6">
        <div className="space-y-2">
          <Link href="/settings" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
            <ChevronLeft size={16} /> Settings
          </Link>
          <h1 className="text-3xl font-extrabold tracking-tight">AI playground</h1>
          <p className="text-muted-foreground">Category examples use your active category paths and synthetic transactions. Only the displayed prompt goes to local Ollama. No history is saved.</p>
        </div>
        <Playground current={current} />
      </div>
    </AppShell>
  );
}

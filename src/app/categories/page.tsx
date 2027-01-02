import Link from "next/link";

import { createCategoryAction } from "@/app/actions";
import { AppShell } from "@/components/layout/app-shell";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { categoryPaths } from "@/lib/finance/category-paths";
import { prisma } from "@/lib/prisma";
import { formatCurrency, toTitleCase } from "@/lib/utils";
import { deleteUnusedCategory, updateCategoryTarget, updateCategoryType } from "./actions";
import { CategoryScopeFields, CategoryTypeOptions } from "./category-scope-fields";

function usage(count: number, label: string, plural = label + "s") {
  return count ? `${count} ${count === 1 ? label : plural}` : null;
}

export default async function CategoriesPage({ searchParams }: { searchParams: Promise<{ issue?: string; edit?: string }> }) {
  const { issue, edit } = await searchParams;
  const editing = edit === "1";
  const categories = categoryPaths(await prisma.category.findMany({
    include: { _count: { select: { children: true, transactions: true, rules: true, monthlyAdjustments: true, sharedAdjustments: true } } },
    orderBy: { name: "asc" }
  }));
  const active = categories.filter((item) => item.active);
  const roots = active.filter((item) => !item.parentCategoryId);
  const archived = categories.filter((item) => !item.active);
  const targetForm = (category: typeof categories[number]) => (
    <form action={updateCategoryTarget} className="flex items-center gap-2">
      <input type="hidden" name="id" value={category.id} />
      <Input className="w-32" name="expected" type="number" min="0" step="0.01" placeholder="No target"
        aria-label={`Monthly target for ${category.path}`} defaultValue={category.expectedMonthlyAmount?.toString()} />
      <Button type="submit" aria-label={`Save target for ${category.path}`} size="sm" variant="outline">Save</Button>
    </form>
  );
  const controls = (category: typeof categories[number]) => {
    if (!editing) return targetForm(category);
    const { children, transactions, rules, monthlyAdjustments, sharedAdjustments } = category._count;
    const references = [
      usage(children, "subcategory", "subcategories"),
      usage(transactions, "transaction"),
      usage(rules, "rule"),
      usage(monthlyAdjustments + sharedAdjustments, "adjustment")
    ].filter(Boolean);
    if (references.length) return <span className="text-sm text-muted-foreground">In use · {references.join(" · ")}</span>;
    if (category.expectedMonthlyAmount != null) return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">Clear and save the target first</span>
        {targetForm(category)}
      </div>
    );
    return (
      <details className="text-right text-sm">
        <summary className="cursor-pointer py-2 font-medium text-destructive" aria-label={`Delete ${category.path}`}>Delete</summary>
        <form action={deleteUnusedCategory} className="flex flex-wrap items-center justify-end gap-2">
          <span>Permanently delete {category.path}?</span>
          <Button name="confirmDelete" value={category.id} type="submit" size="sm" className="bg-destructive text-destructive-foreground">
            Confirm deletion
          </Button>
        </form>
      </details>
    );
  };

  return (
    <AppShell pathname="/categories">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-2">
            <h1 className="text-3xl font-extrabold tracking-tight">Categories</h1>
            <p className="text-muted-foreground">{roots.length} categories · {active.length - roots.length} optional subcategories</p>
          </div>
          <Link href={editing ? "/categories" : "/categories?edit=1"} className={buttonVariants({ variant: "outline" })}>
            {editing ? "Done" : "Edit categories"}
          </Link>
        </div>
        {issue && <p role="alert" className="text-sm text-destructive">{issue === "protected"
          ? "This category changed or is in use. Nothing was deleted."
          : issue === "target"
          ? "Enter a nonnegative amount with up to two decimal places."
          : issue === "type"
          ? "Choose a valid transaction type for the top-level category."
          : "Choose a top-level parent and a unique name without the › separator or the reserved name REVIEW."}</p>}
        {archived.length > 0 && (
          <Card>
            <details className="p-5">
              <summary className="cursor-pointer font-semibold">Archived labels · {archived.reduce((n, item) => n + item._count.transactions, 0)} linked transactions</summary>
              <p className="my-3 text-sm text-muted-foreground">Historical assignments stay in reports. Archived targets are inactive. Review transactions before moving mixed labels. <Link href="/rules" className="text-primary underline">View rules</Link></p>
              <ul className="divide-y text-sm">
                {archived.map(({ id, path, _count, expectedMonthlyAmount }) => (
                  <li key={id} className="flex flex-wrap justify-between gap-2 py-2">
                    <span>{path}{expectedMonthlyAmount != null && <span className="text-muted-foreground"> · {formatCurrency(Number(expectedMonthlyAmount))} former target</span>}</span>
                    <span>{_count.rules} rules · {_count.monthlyAdjustments + _count.sharedAdjustments} adjustments · { _count.transactions
                      ? <Link href={{ pathname: "/transactions", query: { categoryId: id, month: "all" } }} className="text-primary underline">{_count.transactions} transactions</Link>
                      : "0 transactions"}</span>
                  </li>
                ))}
              </ul>
            </details>
          </Card>
        )}
        <Card>
          <details className="p-5">
            <summary className="cursor-pointer font-semibold">Add a category or subcategory</summary>
            <form action={createCategoryAction} className="mt-4 grid gap-3 md:grid-cols-2">
              <Input className="md:col-span-2" name="name" required placeholder="Category name" aria-label="Category name" />
              <CategoryScopeFields roots={roots.map(({ id, name, transactionType }) => ({ id, name, transactionType }))} />
              <Input min="0" name="expectedMonthlyAmount" placeholder="Expected monthly amount" step="0.01" type="number" />
              <Input name="color" placeholder="Color hex" />
              <Input name="icon" placeholder="Emoji or icon name" />
              <Button type="submit">Save category</Button>
            </form>
          </details>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{editing ? "Clean up categories" : "Monthly targets"}</CardTitle>
            <CardDescription>{editing
              ? "You can delete unused categories and subcategories. Remove subcategories before deleting a parent. Even paused rules keep their categories in use."
              : "Choose a parent directly or add detail with a subcategory. Each parent includes its own purchases and all its children. A child target tracks that part of the budget separately."}</CardDescription>
          </CardHeader>
          <CardContent className="divide-y">
            {roots.map((parent) => {
              const children = active.filter((child) => child.parentCategoryId === parent.id);
              return (
                <div className="space-y-2 py-4" key={parent.id}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <Link href={{ pathname: "/transactions", query: { categoryId: parent.id, month: "all" } }} className="font-semibold hover:underline">{parent.name}</Link>
                      {!editing && <span className="ml-2 text-xs text-muted-foreground">{toTitleCase(parent.transactionType)}</span>}
                    </div>
                    {controls(parent)}
                  </div>
                  {editing && (
                    <form action={updateCategoryType} className="flex flex-wrap items-center gap-2 text-sm">
                      <input type="hidden" name="id" value={parent.id} />
                      <Select className="w-44" aria-label={`Transaction type for ${parent.name}`} name="transactionType" defaultValue={parent.transactionType}>
                        <CategoryTypeOptions />
                      </Select>
                      <Button type="submit" size="sm" variant="outline">Save type</Button>
                    </form>
                  )}
                  {children.length > 0 && <details className="text-sm" open={editing}>
                    <summary className="cursor-pointer text-muted-foreground">{editing ? "Subcategories" : children.map(({ name }) => name).join(" · ")}</summary>
                    <div className="mt-2 space-y-2 border-l-2 pl-4">
                      {children.map((child) => (
                        <div key={child.id} className="flex flex-wrap items-center justify-between gap-2">
                          <Link href={{ pathname: "/transactions", query: { categoryId: child.id, month: "all" } }} className="hover:underline">{child.name}</Link>
                          {controls(child)}
                        </div>
                      ))}
                    </div>
                  </details>}
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}

"use client";

import type { TransactionType } from "@prisma/client";
import Link from "next/link";
import { useState } from "react";

import { Select } from "@/components/ui/select";
import { categoriesForType, type TypedCategoryOption } from "@/lib/finance/category-paths";
import { toTitleCase } from "@/lib/utils";

export function TypeCategoryFields({ transactionTypes, categories, initialType, initialCategory }: {
  transactionTypes: readonly TransactionType[];
  categories: TypedCategoryOption[];
  initialType: TransactionType;
  initialCategory?: { id: string; name: string; active: boolean } | null;
}) {
  const [type, setType] = useState(initialType);
  const [categoryId, setCategoryId] = useState(initialCategory?.id ?? "");
  const options = categoriesForType(categories, type);
  const existingOnly = type === initialType && initialCategory && categoryId === initialCategory.id && !options.some(({ id }) => id === initialCategory.id);

  return (
    <>
      <label className="block min-w-0 space-y-1 text-sm font-medium">
        <span>Type</span>
        <Select className="h-11 text-base" name="type" value={type} onChange={(event) => {
          const nextType = event.target.value as TransactionType;
          setType(nextType);
          if (!categoriesForType(categories, nextType).some(({ id }) => id === categoryId)) setCategoryId("");
        }}>
          {transactionTypes.map((value) => <option key={value} value={value}>{toTitleCase(value)}</option>)}
        </Select>
      </label>
      <label className="block min-w-0 space-y-1 text-sm font-medium">
        <span>Category or subcategory</span>
        <Select className="h-11 text-base" name="categoryId" value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
          <option value="">No category yet</option>
          {existingOnly && <option value={initialCategory.id}>
            {initialCategory.name} ({initialCategory.active ? "existing assignment" : "archived"})
          </option>}
          {options.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </Select>
      </label>
      {options.length === 0 && (
        <p className="text-sm text-muted-foreground md:col-start-2">
          No categories for this type. <Link href="/categories" className="text-primary underline">Manage categories</Link>
        </p>
      )}
    </>
  );
}

"use client";

import type { TransactionType } from "@prisma/client";
import { useState } from "react";

import { Select } from "@/components/ui/select";
import { categoryTypes } from "@/lib/finance/category-paths";
import { toTitleCase } from "@/lib/utils";

export function CategoryTypeOptions() {
  return categoryTypes.map((type) => <option key={type} value={type}>{toTitleCase(type)}</option>);
}

export function CategoryScopeFields({ roots }: { roots: { id: string; name: string; transactionType: TransactionType }[] }) {
  const [parentId, setParentId] = useState("");
  const [type, setType] = useState("expense");
  const parent = roots.find(({ id }) => id === parentId);

  return (
    <>
      <label className="block min-w-0 space-y-1 text-sm font-medium">
        <span>Parent category</span>
        <Select value={parentId} onChange={(event) => setParentId(event.target.value)} name="parentCategoryId">
          <option value="">Top-level category</option>
          {roots.map(({ id, name }) => <option value={id} key={id}>{name}</option>)}
        </Select>
      </label>
      <label className="block min-w-0 space-y-1 text-sm font-medium">
        <span>{parent ? "Inherited transaction type" : "Transaction type"}</span>
        <Select name="transactionType" disabled={Boolean(parent)} value={parent?.transactionType ?? type}
          onChange={(event) => setType(event.target.value)}>
          <CategoryTypeOptions />
        </Select>
      </label>
    </>
  );
}

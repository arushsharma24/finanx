"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { bulkUpdateTransactionsAction } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatCurrency, formatDateLabel } from "@/lib/utils";

type TransactionRow = {
  id: string;
  date: Date;
  amount: number;
  type: string;
  direction: string;
  description: string;
  accountName: string;
  categoryName: string | null;
  confidence: string;
  isShared: boolean;
  excludeFromSpending: boolean;
};

export function TransactionBulkTable({
  month,
  filters,
  transactions,
  categories
}: {
  month: string;
  filters: Record<string, string>;
  transactions: TransactionRow[];
  categories: Array<{ id: string; name: string }>;
}) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const allSelected = useMemo(
    () => transactions.length > 0 && selectedIds.length === transactions.length,
    [selectedIds.length, transactions.length]
  );

  return (
    <div className="space-y-4">
      <form action={bulkUpdateTransactionsAction} className="grid gap-3 rounded-md border bg-card/70 p-4 md:grid-cols-5">
        <input name="ids" type="hidden" value={selectedIds.join(",")} />
        <input name="returnQuery" type="hidden" value={new URLSearchParams({ ...filters, month }).toString()} />
        <select className="rounded-md border bg-background px-4 py-2 text-sm" name="bulkAction" defaultValue="setCategory">
          <option value="setCategory">Set category</option>
          <option value="setType">Set type</option>
          <option value="markShared">Mark shared</option>
          <option value="exclude">Exclude from spending</option>
        </select>
        <select className="rounded-md border bg-background px-4 py-2 text-sm" name="bulkCategoryId" defaultValue="">
          <option value="">Pick category</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
        <select className="rounded-md border bg-background px-4 py-2 text-sm" name="bulkType" defaultValue="expense">
          {["expense", "income", "investment", "transfer", "reimbursement", "split_settlement", "refund", "adjustment", "unknown"].map((type) => (
            <option key={type} value={type}>
              {type}
            </option>
          ))}
        </select>
        <div className="self-center text-sm text-muted-foreground">{selectedIds.length} selected</div>
        <Button disabled={selectedIds.length === 0} type="submit">
          Apply bulk change
        </Button>
      </form>

      <div className="overflow-x-auto rounded-md border">
        <table className="min-w-full divide-y divide-border text-sm">
          <thead className="bg-secondary/50">
            <tr>
              <th className="px-4 py-3 text-left">
                <input
                  aria-label="Select all transactions on this page"
                  checked={allSelected}
                  onChange={() =>
                    setSelectedIds(allSelected ? [] : transactions.map((transaction) => transaction.id))
                  }
                  type="checkbox"
                />
              </th>
              <th className="px-4 py-3 text-left">Date</th>
              <th className="px-4 py-3 text-left">Description</th>
              <th className="px-4 py-3 text-left">Account</th>
              <th className="px-4 py-3 text-left">Type</th>
              <th className="px-4 py-3 text-left">Category</th>
              <th className="px-4 py-3 text-right">Amount</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border bg-card/70">
            {transactions.map((transaction) => (
              <tr key={transaction.id}>
                <td className="px-4 py-3 align-top">
                  <input
                    aria-label={`Select ${transaction.description}`}
                    checked={selectedIds.includes(transaction.id)}
                    onChange={() =>
                      setSelectedIds((current) =>
                        current.includes(transaction.id)
                          ? current.filter((id) => id !== transaction.id)
                          : [...current, transaction.id]
                      )
                    }
                    type="checkbox"
                  />
                </td>
                <td className="px-4 py-3 align-top">{formatDateLabel(transaction.date)}</td>
                <td className="px-4 py-3 align-top">
                  <div className="font-medium">{transaction.description}</div>
                  <div className="mt-1 flex flex-wrap gap-2">
                    <Badge>{transaction.confidence}</Badge>
                    {transaction.isShared ? <Badge>shared</Badge> : null}
                    {transaction.excludeFromSpending ? <Badge>excluded</Badge> : null}
                  </div>
                </td>
                <td className="px-4 py-3 align-top">{transaction.accountName}</td>
                <td className="px-4 py-3 align-top">
                  <Badge className="capitalize">{transaction.type}</Badge>
                </td>
                <td className="px-4 py-3 align-top">{transaction.categoryName ?? "Uncategorized"}</td>
                <td className="px-4 py-3 text-right align-top">
                  <span className={transaction.direction === "outflow" ? "text-foreground" : "text-primary"}>
                    {formatCurrency(transaction.amount)}
                  </span>
                </td>
                <td className="px-4 py-3 text-right align-top">
                  <Link
                    aria-label={`Edit ${transaction.description}`}
                    className="font-semibold text-primary underline-offset-4 hover:underline"
                    href={{ pathname: "/transactions", query: { ...filters, month, edit: transaction.id }, hash: "edit-transaction" }}
                  >
                    Edit
                  </Link>
                </td>
              </tr>
            ))}
            {transactions.length === 0 ? (
              <tr>
                <td className="px-4 py-8 text-center text-muted-foreground" colSpan={8}>
                  No transactions matched this filter.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}

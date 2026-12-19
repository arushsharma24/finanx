"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef } from "react";

import {
  categorizeTransactionAction,
  createRuleFromDecisionAction,
  recategorizeUncategorizedAction,
  skipQueueTransactionAction
} from "@/app/actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMonthValue } from "@/lib/finance/period";
import { formatCurrency, formatDateLabel } from "@/lib/utils";

export function CategorizeQueue({
  transaction,
  categories,
  canSkip
}: {
  transaction: {
    id: string;
    date: Date;
    amount: number;
    rawDescription: string;
    accountName: string;
    categoryId: string | null;
    displayName: string | null;
    notes: string | null;
  };
  categories: Array<{ id: string; name: string }>;
  canSkip: boolean;
}) {
  const detailCategories = useMemo(() => categories.filter(({ name }) => !/^(?:investments?|transfers?)$/i.test(name)), [categories]);
  const topCategories = detailCategories.slice(0, 9);
  const suggestedCategory = detailCategories.find(({ id }) => id === transaction.categoryId);
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const acceptSuggestionRef = useRef<HTMLButtonElement | null>(null);
  const skipRef = useRef<HTMLButtonElement | null>(null);
  const unknownRef = useRef<HTMLButtonElement | null>(null);
  const ruleRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
        (event.target instanceof HTMLElement && event.target.closest("a, button, input, textarea, select, [contenteditable]"))) return;

      if (event.key >= "1" && event.key <= "9") {
        const index = Number(event.key) - 1;
        buttonRefs.current[index]?.click();
      }

      if (event.key === "Enter") {
        acceptSuggestionRef.current?.click();
      }

      if (event.key.toLowerCase() === "s") {
        skipRef.current?.click();
      }

      if (event.key.toLowerCase() === "u") {
        unknownRef.current?.click();
      }

      if (event.key.toLowerCase() === "r") {
        ruleRef.current?.click();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
      <Card>
        <CardHeader>
          <CardTitle>{transaction.displayName ?? transaction.rawDescription}</CardTitle>
          <CardDescription>
            {formatCurrency(transaction.amount)} on {formatDateLabel(transaction.date)} from {transaction.accountName}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {transaction.displayName && <p className="break-words text-sm text-muted-foreground">{transaction.rawDescription}</p>}
          {transaction.notes && <p className="whitespace-pre-wrap break-words text-sm">{transaction.notes}</p>}
          <form action={categorizeTransactionAction} className="flex flex-wrap gap-2">
            <input name="transactionId" type="hidden" value={transaction.id} />
            <select name="categoryId" aria-label="All categories" className="rounded-xl border px-3" required defaultValue="">
              <option value="">Choose any category</option>
              {[...detailCategories].sort((a, b) => a.name.localeCompare(b.name)).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
            <Button type="submit">Apply category</Button>
            <Link className="self-center text-sm font-medium text-primary underline" href={{ pathname: "/review", query: { transaction: transaction.id, month: transaction.date.toISOString().slice(0, 7) } }}>Change type</Link>
          </form>
          <div className="grid gap-3 md:grid-cols-2">
            {topCategories.map((category, index) => (
              <form action={categorizeTransactionAction} key={category.id}>
                <input name="transactionId" type="hidden" value={transaction.id} />
                <input name="categoryId" type="hidden" value={category.id} />
                <Button
                  className="w-full justify-between rounded-3xl bg-card text-foreground shadow-cockpit hover:bg-secondary"
                  ref={(element) => {
                    buttonRefs.current[index] = element;
                  }}
                  type="submit"
                  variant="outline"
                >
                  <span>{category.name}</span>
                  <span className="text-xs text-muted-foreground">{index + 1}</span>
                </Button>
              </form>
            ))}
          </div>
          {suggestedCategory ? (
            <form action={categorizeTransactionAction}>
              <input name="transactionId" type="hidden" value={transaction.id} />
              <input name="categoryId" type="hidden" value={suggestedCategory.id} />
              <Button ref={acceptSuggestionRef} type="submit">
                Accept current category
              </Button>
            </form>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Queue actions</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <form action={skipQueueTransactionAction}>
            <input name="transactionId" type="hidden" value={transaction.id} />
            <Button className="w-full" ref={skipRef} type="submit" disabled={!canSkip} variant="secondary">
              Skip to a random transaction (S)
            </Button>
          </form>
          <Link className={buttonVariants({ variant: "outline", className: "w-full" })}
            href={{ pathname: "/transactions", query: { month: formatMonthValue(transaction.date), edit: transaction.id, from: "queue" }, hash: "edit-transaction" }}>
            Edit transaction details
          </Link>
          <form action={recategorizeUncategorizedAction}>
            <input name="transactionId" type="hidden" value={transaction.id} />
            <Button className="w-full" type="submit" variant="secondary">
              Re-run suggestions
            </Button>
          </form>
          <form action={categorizeTransactionAction}>
            <input name="transactionId" type="hidden" value={transaction.id} />
            <input name="categoryId" type="hidden" value="" />
            <Button className="w-full" ref={unknownRef} type="submit" variant="outline">
              Mark unknown (U)
            </Button>
          </form>
          <form action={createRuleFromDecisionAction}>
            <input name="transactionId" type="hidden" value={transaction.id} />
            <p className="mb-2 text-sm text-muted-foreground">Matches this description on this account.</p>
            <Button className="w-full" ref={ruleRef} type="submit" variant="outline">
              Create rule from decision (R)
            </Button>
          </form>
          <p className="text-xs text-muted-foreground">Keyboard: `1-9` choose category, `S` skip, `U` mark unknown, `R` create rule.</p>
        </CardContent>
      </Card>
    </div>
  );
}

"use client";

import { useEffect, useMemo, useRef } from "react";

import {
  categorizeTransactionAction,
  createRuleFromDecisionAction,
  recategorizeUncategorizedAction
} from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency, formatDateLabel } from "@/lib/utils";

export function CategorizeQueue({
  transaction,
  categories
}: {
  transaction: {
    id: string;
    date: Date;
    amount: number;
    rawDescription: string;
    accountName: string;
    categoryName: string | null;
  };
  categories: Array<{ id: string; name: string }>;
}) {
  const topCategories = useMemo(() => categories.slice(0, 9), [categories]);
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const acceptSuggestionRef = useRef<HTMLButtonElement | null>(null);
  const skipRef = useRef<HTMLButtonElement | null>(null);
  const unknownRef = useRef<HTMLButtonElement | null>(null);
  const ruleRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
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
          <CardTitle>{transaction.rawDescription}</CardTitle>
          <CardDescription>
            {formatCurrency(transaction.amount)} on {formatDateLabel(transaction.date)} from {transaction.accountName}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 md:grid-cols-2">
            {topCategories.map((category, index) => (
              <form action={categorizeTransactionAction} key={category.id}>
                <input name="transactionId" type="hidden" value={transaction.id} />
                <input name="categoryId" type="hidden" value={category.id} />
                <Button
                  className="w-full justify-between rounded-3xl bg-white text-foreground shadow-cockpit hover:bg-secondary"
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
          {transaction.categoryName ? (
            <form action={categorizeTransactionAction}>
              <input name="transactionId" type="hidden" value={transaction.id} />
              <input name="categoryId" type="hidden" value={categories.find((category) => category.name === transaction.categoryName)?.id ?? ""} />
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
          <CardDescription>Keep v1 fast and accurate with simple shortcuts.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <form action={recategorizeUncategorizedAction}>
            <input name="transactionId" type="hidden" value={transaction.id} />
            <Button className="w-full" ref={skipRef} type="submit" variant="secondary">
              Re-run suggestions (S)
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
            <select className="mb-3 w-full rounded-2xl border bg-background px-4 py-2 text-sm" name="strategy" defaultValue="contains">
              <option value="contains">Contains keyword</option>
              <option value="exact">Exact description</option>
              <option value="same-account">Same account + merchant</option>
            </select>
            <Button className="w-full" ref={ruleRef} type="submit" variant="outline">
              Create rule from decision (R)
            </Button>
          </form>
          <p className="text-xs text-muted-foreground">Keyboard: `1-9` choose category, `S` refresh suggestions, `U` mark unknown, `R` create rule.</p>
        </CardContent>
      </Card>
    </div>
  );
}

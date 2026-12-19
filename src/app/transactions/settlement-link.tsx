"use client";

import { useEffect, useRef, useState } from "react";

import { Select } from "@/components/ui/select";
import { formatCurrency } from "@/lib/utils";

type Expense = {
  id: string;
  label: string;
  month: string;
  category: string;
  alreadyAdjusted: boolean;
  remainingPaise: number;
};

export function settlementPreview(data: FormData, expenses: Expense[]) {
  if (data.get("type") !== "split_settlement" || data.get("direction") !== "inflow") return "";
  const expense = expenses.find((item) => item.id === data.get("settledExpenseId"));
  if (data.has("excludeFromSpending")) return "This credit is excluded from spending.";
  if (expense?.alreadyAdjusted) return "The original expense is excluded or already uses your personal share. This credit won’t reduce spending again.";
  const paise = Math.round(Number(data.get("amount")) * 100);
  if (!Number.isSafeInteger(paise) || paise <= 0) return "";
  const month = String(data.get("date")).slice(0, 7);
  if (!expense) return `Without a link, this credit reduces spending in ${month} by ${formatCurrency(paise / 100)}.`;
  const net = expense.remainingPaise - paise;
  return `${expense.category} · ${expense.month} · After this repayment, your net spending on this expense will be ${formatCurrency(net / 100)}. The credit stays in ${month} and adds nothing to Earned.` +
    (net < 0 ? " Repayments exceed the expense. Check the amount and link before saving." : "");
}

export function SettlementLink({ expenses, selected }: { expenses: Expense[]; selected: string }) {
  const select = useRef<HTMLSelectElement>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const form = select.current?.form;
    if (!form) return;
    const refresh = () => setMessage(settlementPreview(new FormData(form), expenses));
    refresh();
    form.addEventListener("input", refresh);
    return () => form.removeEventListener("input", refresh);
  }, [expenses]);

  return (
    <div className="min-w-0 space-y-2 md:col-span-2">
      <label htmlFor="settledExpenseId" className="text-sm font-medium">Original expense for a split settlement</label>
      <Select id="settledExpenseId" name="settledExpenseId" ref={select} defaultValue={selected}>
        <option value="">No linked expense</option>
        {expenses.map((expense) => <option key={expense.id} value={expense.id}>{expense.label}</option>)}
      </Select>
      {message && <p role="status" className="rounded-md bg-secondary p-3 text-sm">{message}</p>}
    </div>
  );
}

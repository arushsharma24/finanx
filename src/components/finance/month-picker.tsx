"use client";

import type { Route } from "next";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";

import { Select } from "@/components/ui/select";

type MonthPickerProps = { month: string; label?: string; options: { value: string; label: string }[] };

export function MonthPicker({ month, label = "Month", options }: MonthPickerProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  function changeMonth(value: string) {
    const next = new URLSearchParams(searchParams.toString());
    next.set("month", value);
    if (pathname === "/transactions") {
      next.delete("edit");
      next.delete("page");
    }
    if (pathname === "/review") {
      next.delete("selected");
      next.delete("notice");
      next.delete("applied");
    }
    startTransition(() => router.replace(`${pathname}?${next}` as Route, { scroll: false }));
  }

  return (
    <label aria-busy={pending} className="block space-y-1 text-sm font-medium">
      <span>{label}</span>
      <Select key={month} defaultValue={month} onChange={(event) => changeMonth(event.target.value)}>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </Select>
    </label>
  );
}

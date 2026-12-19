"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import type { ModelProfiles } from "@/lib/ai/profiles";
import { applyCategories } from "./actions";

type Category = { id: string; name: string };
type Expense = {
  id: string; updatedAt: string; description: string; label: string | null; notes: string | null;
  current?: string; detail: string; amount: string;
};
type Decision = { categoryId: string; checked: boolean; reason: string; possibleRefunds?: { date: string; description: string; evidence: string }[] };

export function Assistant({ rows, categories, profiles, archived }: {
  rows: Expense[]; categories: Category[]; profiles: ModelProfiles; archived: boolean;
}) {
  const [profile, setProfile] = useState<keyof ModelProfiles>("fast");
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [current, setCurrent] = useState("");
  const [error, setError] = useState("");
  const [saving, startSaving] = useTransition();
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  const after = rows[rows.length - 1].id;
  const selected = rows.flatMap(({ id, updatedAt }) => {
    const item = decisions[id];
    const category = item?.checked && categories.find(option => option.id === item.categoryId);
    return category ? [{ id, updatedAt, categoryId: category.id, path: category.name }] : [];
  });
  const pending = rows.filter(row => !decisions[row.id]);

  async function suggest() {
    if (controller.current) return;
    const run = new AbortController();
    controller.current = run;
    setError("");
    try {
      for (const { id, updatedAt } of pending) {
        setCurrent(id);
        const response = await fetch("/api/suggestions", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, updatedAt, profile }), signal: run.signal
        });
        const data = await response.json();
        if (run.signal.aborted) break;
        if (!response.ok && response.status !== 422) {
          setError(data.error || "Could not get a suggestion. Try again.");
          break;
        }
        const category = categories.find(option => option.id === data.category?.id && option.name === data.category?.name);
        const reason = data.error ?? (data.category && !category ? "Categories changed. Refresh before trying again." : data.reason);
        setDecisions(previous => ({ ...previous, [id]: { categoryId: category?.id ?? "", checked: false, reason, possibleRefunds: data.possibleRefunds } }));
      }
    } catch {
      if (!run.signal.aborted) setError("Could not reach the assistant. Retry or choose categories manually.");
    } finally {
      setCurrent("");
      controller.current = null;
    }
  }

  function save() {
    startSaving(async () => {
      const message = await applyCategories({ selections: selected, after, archived });
      if (message) setError(message);
    });
  }

  return (
    <Card className="divide-y">
      <div className="space-y-3 p-5">
        <div className="flex flex-wrap items-center gap-3">
          <Select className="w-auto max-w-full" aria-label="Model profile" value={profile} disabled={!!current || saving || !pending.length}
            onChange={event => setProfile(event.target.value as keyof ModelProfiles)}>
            <option value="fast">Fast · {profiles.fast}</option>
            <option value="deep">Deep · {profiles.deep}</option>
          </Select>
          {current ? <Button variant="outline" onClick={() => controller.current?.abort()}>Stop</Button> :
            <Button onClick={suggest} disabled={saving || !pending.length || !categories.length}>
              {pending.length ? `Suggest for ${pending.length} ${pending.length === 1 ? "expense" : "expenses"}` : "Suggestions ready"}
            </Button>}
          <span role="status" className="text-sm text-muted-foreground">
            {current && `Reading ${rows.length - pending.length + 1} of ${rows.length}…`}
          </span>
        </div>
        <p className="text-sm text-muted-foreground">Local Ollama receives descriptions, amounts, labels, notes, category choices and counts of matching confirmed categories. Review each suggestion, change it if needed and tick the ones to apply.</p>
      </div>
      {rows.map(row => {
        const item = decisions[row.id];
        return (
          <div key={row.id} className="grid items-start gap-3 p-5 md:grid-cols-2">
            <div className="min-w-0 space-y-1 break-words text-sm">
              <div className="flex items-start justify-between gap-3 font-semibold">
                <span className="min-w-0">{row.label || row.description}</span>
                <span className="tabular-nums">{row.amount}</span>
              </div>
              {row.label && <p>{row.description}</p>}
              {row.notes && <p>{row.notes}</p>}
              <p className="text-muted-foreground">{row.detail} · {row.current ?? "Uncategorized"}</p>
            </div>
            {item ? (
              <div className="space-y-2">
                <div className="flex items-center gap-3">
                  <Select aria-label={`Category for ${row.description}`} value={item.categoryId} disabled={saving}
                    onChange={event => {
                      const categoryId = event.target.value;
                      setDecisions(previous => ({ ...previous, [row.id]: { categoryId, checked: false, reason: "Your selection", possibleRefunds: item.possibleRefunds } }));
                    }}>
                    <option value="">Needs review · Choose manually</option>
                    {categories.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
                  </Select>
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <input type="checkbox" className="size-4" aria-label={`Apply category for ${row.description}`}
                      disabled={saving || !item.categoryId} checked={item.checked}
                      onChange={() => setDecisions(previous => ({ ...previous, [row.id]: { ...item, checked: !item.checked } }))} />
                    Apply
                  </label>
                </div>
                <p className="break-words text-sm text-muted-foreground">{item.reason}</p>
                {item.possibleRefunds?.map((refund, index) => <p key={index} className="break-words text-sm text-muted-foreground">
                  Possible refund · {refund.date} · {refund.description} ({refund.evidence})
                </p>)}
              </div>
            ) : <p className="text-sm text-muted-foreground">{current === row.id ? "Generating suggestion…" : "Awaiting suggestion"}</p>}
          </div>
        );
      })}
      <div className="space-y-2 p-5">
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-wrap items-center gap-4">
          <Button onClick={save} disabled={!selected.length || !!current || saving}>{saving ? "Applying…" : `Apply selected (${selected.length}) and continue`}</Button>
          {!saving && !current && !selected.length && <Link className="text-sm font-medium text-primary underline"
            href={{ pathname: "/categorize/assistant", query: { after, ...(archived && { archived: "1" }) } }}>Skip this group</Link>}
          <span className="text-sm text-muted-foreground">Unchecked expenses stay in the queue.</span>
        </div>
      </div>
    </Card>
  );
}

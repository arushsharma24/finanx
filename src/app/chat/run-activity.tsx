"use client";

import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";

import type { ChatModelStats, ChatUpdate } from "@/lib/ai/chat-types";

export type ChatRun = { updates: ChatUpdate[]; elapsedMs: number };

function duration(ms: number) {
  return ms < 1000 ? Math.round(ms) + " ms" : (ms / 1000).toFixed(1) + " s";
}

function ModelStats({ stats }: { stats?: ChatModelStats }) {
  if (!stats) return null;
  const { loadMs, inputTokens, outputTokens, promptMs, generationMs, tokensPerSecond } = stats;
  const values = [
    loadMs === undefined ? null : `${duration(loadMs)} model load`,
    inputTokens === undefined ? null : `${inputTokens.toLocaleString()} prompt tokens${promptMs === undefined ? "" : ` in ${duration(promptMs)}`}`,
    outputTokens === undefined ? null : `${outputTokens.toLocaleString()} generated tokens${generationMs === undefined ? "" : ` in ${duration(generationMs)}`}`,
    tokensPerSecond === undefined ? null : `${tokensPerSecond.toFixed(1)} tokens/s`
  ].filter(Boolean);
  return values.length ? <p className="text-xs text-muted-foreground">{values.join(" · ")}</p> : null;
}

export function RunActivity({ run, startedAt }: { run: ChatRun; startedAt?: number }) {
  const [clock, setClock] = useState(0);
  const active = startedAt !== undefined;
  useEffect(() => {
    if (startedAt === undefined) return;
    const tick = () => setClock(performance.now() - startedAt);
    tick();
    const timer = window.setInterval(tick, 200);
    return () => window.clearInterval(timer);
  }, [startedAt]);

  const elapsed = active ? Math.max(run.elapsedMs, clock) : run.elapsedMs;
  const steps: { label: string; start: number; stats?: ChatModelStats }[] = [];
  for (const event of run.updates) {
    if (event.type === "stage") steps.push({ label: event.label, start: event.elapsedMs });
    else if (steps.length) steps[steps.length - 1].stats = event.stats;
  }
  const current = steps.at(-1)?.label ?? "Connecting to Finanx";
  const timeline = <ol className="mt-2 space-y-2">
    {steps.slice(0, active ? -1 : undefined).map((step, index) => {
      const end = steps[index + 1]?.start ?? elapsed;
      return <li key={index} className="text-sm">
        <div className="flex flex-wrap justify-between gap-x-4 text-muted-foreground">
          <span>{step.label}</span>
          <span aria-hidden={active} className="tabular-nums">{duration(Math.max(0, end - step.start))}</span>
        </div>
        <ModelStats stats={step.stats} />
      </li>;
    })}
  </ol>;

  if (!active) return (
    <details className="rounded-md border p-3">
      <summary className="cursor-pointer text-sm font-medium">Run details · {duration(elapsed)}</summary>
      {timeline}
    </details>
  );
  return (
    <section className="rounded-md border p-3" aria-label="Run progress">
      <div className="flex items-center justify-between gap-3">
        <p role="status" className="flex items-center gap-2 text-sm font-medium">
          <LoaderCircle aria-hidden="true" className="size-4 shrink-0 motion-safe:animate-spin" />{current}…
        </p>
        <span aria-hidden="true" className="text-sm tabular-nums text-muted-foreground">{duration(elapsed)}</span>
      </div>
      {timeline}
    </section>
  );
}

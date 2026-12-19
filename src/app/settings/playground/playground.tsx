"use client";

import { LoaderCircle, Play, RefreshCw, Square } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { categoryBenchmark, type CategoryChoice } from "@/lib/ai/category-benchmark";
import { contextTokens, maxPromptBytes, outputTokens, samples, type LocalModel } from "@/lib/ai/playground";
import { defaultProfiles, type ModelProfiles } from "@/lib/ai/profiles";
import { cn } from "@/lib/utils";

import { Results, type Trial } from "./results";

const api = "/api/playground";
const suites = {
  current: "Categories · current labels",
  extra: "Categories · additional checks",
  statements: "Statement identification, mapping and credit review"
};

export function Playground({ current }: { current: CategoryChoice[] }) {
  const [benchmark, setBenchmark] = useState<keyof typeof suites>("current");
  const categories = useMemo(() => categoryBenchmark(current, benchmark === "extra"), [current, benchmark]);
  const cases = benchmark === "statements" ? samples : categories.cases;
  const examples = [...categories.cases, ...samples];
  const [models, setModels] = useState<LocalModel[]>([]);
  const [profiles, setProfiles] = useState(defaultProfiles);
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [suite, setSuite] = useState(false);
  const [prompt, setPrompt] = useState(examples[0].prompt);
  const [json, setJson] = useState(true);
  const [runTitle, setRunTitle] = useState("");
  const [trials, setTrials] = useState<Trial[]>([]);
  const [running, setRunning] = useState(false);
  const controller = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    controller.current = new AbortController();
    const { signal } = controller.current;
    setLoading(true);
    setError("");
    try {
      const response = await fetch(api, { signal, cache: "no-store" });
      const data = await response.json();
      if (signal.aborted) return;
      if (!response.ok) {
        setError(data.error);
        return;
      }
      const available: LocalModel[] = data.models;
      const saved: ModelProfiles = data.profiles;
      setModels(available);
      setProfiles(saved);
      setSelected((previous) => {
        const kept = previous.filter((name) => available.some((model) => model.name === name));
        const preferred = available.find((model) => model.name === saved.fast) ?? available[0];
        return kept.length || !preferred ? kept : [preferred.name];
      });
    } catch {
      if (!signal.aborted) setError("Could not fetch models. Refresh to try again.");
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    return () => controller.current?.abort();
  }, [refresh]);

  async function run() {
    controller.current = new AbortController();
    const { signal } = controller.current;
    const tasks = suite ? cases.map((sample) => ({ ...sample, json: true })) : [{ title: "Prompt", prompt, json }];
    const queue: Trial[] = selected.flatMap((model) => tasks.map((item) => ({ ...item, model })));
    setRunTitle(suite ? suites[benchmark] : "Single prompt");
    setTrials(queue);
    setRunning(true);
    // Finish all prompts on one model before loading the next.
    for (const [index, trial] of queue.entries()) {
      let outcome: Partial<Trial>;
      try {
        const response = await fetch(api, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal,
          body: JSON.stringify({ model: trial.model, prompt: trial.prompt, json: trial.json })
        });
        const data = await response.json();
        outcome = response.ok ? { result: data } : { error: data.error };
      } catch {
        outcome = { error: "Could not reach the playground. Try again." };
      }
      if (signal.aborted) break;
      setTrials((previous) => previous.map((item, i) => i === index ? { ...item, ...outcome } : item));
    }
    setRunning(false);
  }

  const bytes = new TextEncoder().encode(prompt).length;
  const ready = !loading && !error && selected.length > 0 && (suite ? cases.length > 0 : prompt.trim() && bytes <= maxPromptBytes);
  const runningIndex = trials.findIndex((trial) => !trial.result && !trial.error);
  return (
    <>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(18rem,1fr)_2fr]">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <CardTitle>Local models</CardTitle>
              <Button variant="ghost" size="sm" onClick={refresh} disabled={loading || running} aria-label="Refresh models">
                <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
              </Button>
            </div>
            <CardDescription>Choose up to three to compare.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {loading ? <p role="status">Checking Ollama…</p> : error ? <p role="alert">{error}</p>
              : !models.length ? <p>No local text models found. Install a text model in Ollama and refresh.</p>
              : models.map(({ name, bytes }) => {
                const checked = selected.includes(name);
                const disabled = running || (!checked && selected.length >= 3);
                return (
                  <label key={name} className={cn("flex cursor-pointer items-center gap-3 rounded-md border p-3 text-sm",
                    checked && "border-primary bg-primary/5", disabled && "cursor-default opacity-60")}>
                    <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={checked} disabled={disabled}
                      onChange={() => setSelected(checked ? selected.filter((item) => item !== name) : [...selected, name])} />
                    <span className="break-all font-semibold">{name}</span>
                    <span className="ml-auto whitespace-nowrap text-muted-foreground">{(bytes / 1e9).toFixed(1)} GB</span>
                  </label>
                );
              })}
            {!loading && !error && models.length > 0 && (
              <>
                <p className="py-2 text-xs text-muted-foreground">Sizes on disk. Models run one at a time.</p>
                <ProfileControls models={models} saved={profiles} disabled={running}
                  onSave={(value) => {
                    setProfiles(value);
                    setSelected([value.fast]);
                  }}
                  onSelect={(model) => setSelected([model])} />
              </>
            )}
          </CardContent>
        </Card>
        <Card className="min-w-0">
          <CardHeader>
            <div className="flex gap-2">
              <Button aria-pressed={!suite} disabled={running} size="sm" variant={suite ? "ghost" : "secondary"} onClick={() => setSuite(false)}>Single prompt</Button>
              <Button aria-pressed={suite} disabled={running} size="sm" variant={suite ? "secondary" : "ghost"} onClick={() => setSuite(true)}>Benchmark</Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {suite ? (
              <>
                <Select aria-label="Benchmark suite" disabled={running} value={benchmark} onChange={(event) => setBenchmark(event.target.value as keyof typeof suites)}>
                  {Object.entries(suites).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
                </Select>
                {benchmark !== "statements" && (
                  <div className="space-y-2 text-sm text-muted-foreground">
                    <p>Each prompt includes all {current.length} active labels. The model must return one exact path or REVIEW. <Link className="text-primary underline" href="/categories">View categories</Link></p>
                    {categories.error && <p role="alert">{categories.error}</p>}
                    {categories.skipped > 0 && <p>Skipped {categories.skipped} examples because their target label is missing or ambiguous.</p>}
                  </div>
                )}
                {cases.length > 0 && <p className="text-sm text-muted-foreground">{cases.length} synthetic cases per model. Expand a case to inspect the prompt and expected answer.</p>}
                {cases.map((sample) => (
                  <details key={sample.title} className="rounded-md border p-3 text-sm">
                    <summary className="cursor-pointer font-semibold">{sample.title}</summary>
                    <pre className="my-3 whitespace-pre-wrap break-words">{sample.prompt}</pre>
                    <code className="break-all text-primary">{JSON.stringify(sample.expected)}</code>
                  </details>
                ))}
              </>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="prompt" className="font-semibold">Prompt</label>
                  <Select className="w-full sm:w-auto" aria-label="Load an example" value="" disabled={running}
                    onChange={(event) => {
                      const sample = examples[Number(event.target.value)];
                      setPrompt(sample?.prompt ?? "");
                      setJson(Boolean(sample));
                    }}>
                    <option value="" disabled>Load example…</option>
                    <option value="-1">Blank text prompt</option>
                    {examples.map((item, index) => <option key={item.title} value={index}>{item.title}</option>)}
                  </Select>
                </div>
                <Textarea id="prompt" rows={8} className="font-mono text-sm" value={prompt} disabled={running}
                  placeholder="Write a prompt or paste extracted statement text…" onChange={(event) => setPrompt(event.target.value)} />
                <div className="flex flex-wrap justify-between gap-2 text-sm">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" className="size-4 accent-primary" checked={json} disabled={running} onChange={(event) => setJson(event.target.checked)} />
                    JSON output
                  </label>
                  <span className={bytes > maxPromptBytes ? "text-destructive" : "text-muted-foreground"}>{bytes} / {maxPromptBytes} bytes</span>
                </div>
              </>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
              <p className="text-xs text-muted-foreground">Temperature 0 · {contextTokens} context · {outputTokens} output tokens max</p>
              {running ? (
                <Button variant="outline" className="gap-2" onClick={() => controller.current?.abort()}><Square size={14} /> Stop</Button>
              ) : (
                <Button className="gap-2" onClick={run} disabled={!ready}><Play size={15} />
                  {suite ? "Run benchmark" : selected.length > 1 ? "Compare models" : "Run prompt"}
                </Button>
              )}
            </div>
            {running && runningIndex >= 0 && (
              <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                <LoaderCircle size={16} className="animate-spin" />
                {runningIndex + 1} of {trials.length} · {trials[runningIndex].model} · {trials[runningIndex].title}
              </p>
            )}
          </CardContent>
        </Card>
      </div>
      {trials.length > 0 && <Results runTitle={runTitle} trials={trials} running={running} onClear={() => setTrials([])} />}
    </>
  );
}

function ProfileControls({ models, saved, disabled, onSave, onSelect }: {
  models: LocalModel[];
  saved: ModelProfiles;
  disabled: boolean;
  onSave: (profiles: ModelProfiles) => void;
  onSelect: (model: string) => void;
}) {
  const [draft, setDraft] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const installed = (name: string) => models.some((model) => model.name === name);
  const changed = draft.fast !== saved.fast || draft.deep !== saved.deep;

  async function save() {
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch(api, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft)
      });
      const data = await response.json();
      if (!response.ok) {
        setMessage(data.error);
        return;
      }
      onSave(data.profiles);
      setMessage("Profiles saved. Fast selected for the next run.");
    } catch {
      setMessage("Could not save profiles. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <fieldset disabled={disabled || saving} className="min-w-0 space-y-3 border-t pt-3">
      <legend className="pr-2 font-semibold">Model profiles</legend>
      <p className="text-sm text-muted-foreground">Saved in this browser. Fast is the default for new sessions. Use Deep for more complex tasks.</p>
      {(["fast", "deep"] as const).map((key) => (
        <div key={key} className="flex items-center gap-2">
          <label htmlFor={key} className="w-10 shrink-0 text-sm font-semibold">{key === "fast" ? "Fast" : "Deep"}</label>
          <Select id={key} value={draft[key]} className="min-w-0 text-sm"
            onChange={(event) => {
              setDraft({ ...draft, [key]: event.target.value });
              setMessage("");
            }}>
            {!installed(draft[key]) && <option value={draft[key]} disabled>{draft[key]} (missing)</option>}
            {models.map(({ name }) => <option value={name} key={name}>{name}</option>)}
          </Select>
          <Button size="sm" variant="outline" aria-label={`Use ${key} model`} disabled={!installed(draft[key])}
            onClick={() => onSelect(draft[key])}>Use</Button>
        </div>
      ))}
      <Button size="sm" variant="secondary" disabled={!changed || !installed(draft.fast) || !installed(draft.deep)}
        onClick={save}>{saving ? "Saving…" : "Save profiles"}</Button>
      {message && <p role="status" className="text-sm">{message}</p>}
    </fieldset>
  );
}

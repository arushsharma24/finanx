"use client";

import Link from "next/link";
import { ArrowUp, ArrowUpRight, MessageSquare, Plus } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { chatModel, chatStreamType, maxChatHistory, maxChatQuestion, maxHistoryMessage, type CategoryPreview, type ChatEvidence, type ChatInput, type ChatReply, type ChatScope, type ChatUpdate } from "@/lib/ai/chat-types";
import { formatCurrency, formatDateLabel } from "@/lib/utils";
import { readChatStream } from "./read-chat-stream";
import { RunActivity, type ChatRun } from "./run-activity";

type Turn = { question: string; reply: ChatReply; run: ChatRun };

const prompts = [
  "Summarize this period",
  "Why did my spending change from the previous month?",
  "Show me uncategorized expenses"
];

function EvidenceTable({ evidence }: { evidence: ChatEvidence }) {
  return (
    <section className="space-y-3 rounded-md border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{evidence.title}</h3>
        <Link href={{ pathname: evidence.source.pathname, query: evidence.source.query }} className="inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline">
          {evidence.source.label}<ArrowUpRight aria-hidden="true" className="size-3.5" />
        </Link>
      </div>
      {evidence.detail && <p className="text-sm text-muted-foreground">{evidence.detail}</p>}
      {!!evidence.rows.length && <div className="overflow-x-auto">
        <table className="w-full text-left text-sm tabular-nums" aria-label={evidence.title}>
          <thead className="border-b text-muted-foreground"><tr>
            {evidence.columns.map((label, index) => <th key={index} scope="col" className="py-2 pr-4 font-medium">{label}</th>)}
          </tr></thead>
          <tbody className="divide-y">
            {evidence.rows.map((row, index) => <tr key={index}>
              {row.map((cell, col) => <td key={col} className="py-2 pr-4">{cell}</td>)}
            </tr>)}
          </tbody>
        </table>
      </div>}
    </section>
  );
}

function CategoryReview({ preview, period, disabled, onSaving }: {
  preview: CategoryPreview; period: string; disabled: boolean; onSaving: (saving: boolean) => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [saved, setSaved] = useState(0);
  const [notice, setNotice] = useState("");
  const [expired, setExpired] = useState(false);
  const [saving, setSaving] = useState(false);
  const locked = disabled || expired || !!saved || saving;

  async function apply() {
    if (locked || !selected.length) return;
    setNotice("");
    setSaving(true);
    onSaving(true);
    try {
      const response = await fetch("/api/chat/apply", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: preview.token, ids: selected })
      });
      const data = await response.json() as { count?: number; error?: string };
      if (!response.ok || !data.count) {
        setNotice(data.error ?? "The changes could not be saved.");
        setExpired(response.status === 409);
        return;
      }
      setSaved(data.count);
    } catch {
      setNotice("Could not reach Finanx. Check the ledger or request a fresh preview before trying again.");
    } finally {
      setSaving(false);
      onSaving(false);
    }
  }

  return (
    <section className="space-y-3 rounded-md border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold">Categorize as {preview.category}</h3>
          <p className="text-sm text-muted-foreground">{period} · Matches “{preview.match}”</p>
        </div>
        {!locked && <Button type="button" variant="outline" size="sm" onClick={() =>
          setSelected(selected.length === preview.rows.length ? [] : preview.rows.map(row => row.id))}>
          {selected.length === preview.rows.length ? "Clear selection" : "Select all shown"}
        </Button>}
      </div>
      {preview.more && <p className="text-sm text-muted-foreground">Showing the first {preview.rows.length} expenses. Ask again after reviewing them to see more matches.</p>}
      <ul className="max-h-72 divide-y overflow-y-auto">
        {preview.rows.map(row => (
          <li key={row.id}>
            <label className="flex items-start gap-3 py-3">
              <input type="checkbox" className="mt-1 size-4 shrink-0 accent-primary" checked={selected.includes(row.id)} disabled={locked}
                onChange={event => setSelected(before => event.target.checked ? [...before, row.id] : before.filter(id => id !== row.id))} />
              <span className="min-w-0 flex-1 break-words">
                <span className="block text-sm font-medium">{row.label}</span>
                <span className="block text-sm text-muted-foreground">{formatDateLabel(row.date)} · {row.account} · {row.category}</span>
              </span>
              <span className="text-sm tabular-nums">{formatCurrency(row.amount)}</span>
            </label>
          </li>
        ))}
      </ul>
      {notice && <p role="alert" className="text-sm text-destructive">{notice}</p>}
      {saved ? <p role="status" className="text-sm font-medium text-primary">{saved} {saved === 1 ? "expense" : "expenses"} categorized as {preview.category}.</p>
        : <Button type="button" size="sm" disabled={locked || !selected.length} onClick={apply}>
          {saving ? "Applying…" : `Apply category to ${selected.length} selected`}
        </Button>}
    </section>
  );
}

export function Chat({ months, initialMonth }: { months: { value: string; label: string }[]; initialMonth: string }) {
  const [scope, setScope] = useState<ChatScope>({ month: initialMonth, view: "month" });
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<{ question: string; startedAt: number; activity: ChatRun } | null>(null);
  const [interrupted, setInterrupted] = useState<ChatRun | null>(null);
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);

  const years = [...new Set(months.map(({ value }) => value.slice(0, 4)))];
  const period = scope.view === "year" ? scope.month.slice(0, 4) : months.find(month => month.value === scope.month)?.label ?? scope.month;
  const busy = !!pending || saving;

  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (transcript.current) transcript.current.scrollTop = transcript.current.scrollHeight;
  }, [turns, pending]);

  function reset() {
    setTurns([]);
    setDraft("");
    setNotice("");
    setInterrupted(null);
  }

  function changeScope(next: ChatScope) {
    setScope(next);
    reset();
  }

  async function send(question: string) {
    question = question.trim();
    if (!question || controller.current || saving) return;
    const run = new AbortController();
    controller.current = run;
    const startedAt = performance.now();
    const updates: ChatUpdate[] = [];
    setDraft("");
    setPending({ question, startedAt, activity: { updates: [], elapsedMs: 0 } });
    setNotice("");
    setInterrupted(null);
    const stop = (message: string, elapsedMs = performance.now() - startedAt) => {
      setNotice(message);
      setDraft(question);
      setInterrupted({ updates, elapsedMs });
    };

    const history = turns.flatMap(turn => [
      { role: "user" as const, content: turn.question.slice(0, maxHistoryMessage) },
      { role: "assistant" as const, content: turn.reply.message.slice(0, maxHistoryMessage) }
    ]).slice(-maxChatHistory);
    const body: ChatInput = { scope, history, question };

    try {
      const response = await fetch("/api/chat", {
        method: "POST", headers: { "Content-Type": "application/json", Accept: chatStreamType },
        body: JSON.stringify(body), signal: run.signal
      });
      if (!response.ok) {
        const data = await response.json() as { error?: string };
        stop(data.error ?? "Finanx could not answer. Try again.");
        return;
      }
      if (!response.body) throw new Error("Missing chat response.");
      const event = await readChatStream(response.body, update => {
        updates.push(update);
        setPending({ question, startedAt, activity: { updates: [...updates], elapsedMs: update.elapsedMs } });
      });
      if (event.type === "error") stop(event.message, event.elapsedMs);
      else setTurns(before => [...before, { question, reply: event.reply, run: { updates, elapsedMs: event.elapsedMs } }]);
    } catch {
      stop(run.signal.aborted ? "Stopped the request." : "The connection to Finanx ended before an answer arrived. Try again.");
    } finally {
      controller.current = null;
      setPending(null);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send(draft);
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-3xl font-bold tracking-tight">Chat</h1>
          <p className="text-sm text-muted-foreground">Ask about your ledger or review categories in bulk.</p>
        </div>
        <Button variant="outline" size="sm" disabled={busy || !turns.length} onClick={() => { reset(); composer.current?.focus(); }}>
          <Plus aria-hidden="true" className="mr-1 size-4" />New chat
        </Button>
      </header>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b p-4 sm:px-6">
          <div className="flex flex-wrap gap-3">
            <label className="space-y-1 text-sm font-medium">
              <span>Scope</span>
              <Select value={scope.view} disabled={busy} onChange={event => changeScope({ ...scope, view: event.target.value === "year" ? "year" : "month" })}>
                <option value="month">Month</option>
                <option value="year">Year</option>
              </Select>
            </label>
            <label className="min-w-36 space-y-1 text-sm font-medium">
              <span>{scope.view === "year" ? "Year" : "Month"}</span>
              {scope.view === "year"
                ? <Select value={scope.month.slice(0, 4)} disabled={busy} onChange={event => {
                  const month = months.find(item => item.value.startsWith(event.target.value + "-"));
                  if (month) changeScope({ ...scope, month: month.value });
                }}>{years.map(year => <option key={year}>{year}</option>)}</Select>
                : <Select value={scope.month} disabled={busy} onChange={event => changeScope({ ...scope, month: event.target.value })}>
                  {months.map(month => <option key={month.value} value={month.value}>{month.label}</option>)}
                </Select>}
            </label>
          </div>
          <Badge>Local Ollama · {chatModel}</Badge>
        </div>

        <div ref={transcript} role="log" aria-label="Conversation" className="min-h-72 max-h-[60vh] space-y-5 overflow-y-auto p-4 sm:px-6">
          {!turns.length && !pending && (
            <div className="py-5 sm:py-7">
              <MessageSquare aria-hidden="true" className="mb-3 size-6 text-primary" />
              <h2 className="text-xl font-semibold">Ask about {period}</h2>
              <div className="mt-4 flex flex-wrap gap-2">
                {prompts.map(prompt => <Button key={prompt} size="sm" variant="outline"
                  className="h-auto min-h-9 whitespace-normal text-left" onClick={() => void send(prompt)}>{prompt}</Button>)}
              </div>
            </div>
          )}
          {turns.map(({ question, reply, run }, index) => (
            <div key={index} className="space-y-4">
              <p className="ml-auto w-fit max-w-[90%] whitespace-pre-wrap break-words rounded-lg bg-secondary px-4 py-2">{question}</p>
              <div className="space-y-3">
                <p className="whitespace-pre-wrap break-words leading-relaxed">{reply.message}</p>
                {reply.evidence && <EvidenceTable evidence={reply.evidence} />}
                {reply.additionalEvidence?.map((evidence, index) => <EvidenceTable key={index} evidence={evidence} />)}
                {reply.preview && <CategoryReview preview={reply.preview} period={period} disabled={busy} onSaving={setSaving} />}
                <RunActivity run={run} />
              </div>
            </div>
          ))}
          {pending && <div className="space-y-4">
            <p className="ml-auto w-fit max-w-[90%] whitespace-pre-wrap break-words rounded-lg bg-secondary px-4 py-2">{pending.question}</p>
            <RunActivity run={pending.activity} startedAt={pending.startedAt} />
          </div>}
          {interrupted && <RunActivity run={interrupted} />}
        </div>

        <form onSubmit={submit} className="space-y-2 border-t bg-background/40 p-4 sm:px-6">
          {notice && <p role="alert" className="text-sm text-destructive">{notice}</p>}
          <div className="flex items-end gap-2">
            <Textarea ref={composer} aria-label="Message" placeholder="Ask a question or request a category change"
              rows={2} className="min-h-14 resize-y" maxLength={maxChatQuestion} value={draft} disabled={busy}
              onChange={event => setDraft(event.target.value)} onKeyDown={event => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void send(draft);
                }
              }} />
            {pending
              ? <Button type="button" variant="outline" onClick={() => controller.current?.abort()}>Stop</Button>
              : <Button type="submit" aria-label="Send message" disabled={busy || !draft.trim()}><ArrowUp aria-hidden="true" className="size-5" /></Button>}
          </div>
          <p className="text-xs text-muted-foreground">Changing the period starts a new chat. Messages are cleared when you leave the page.</p>
        </form>
      </Card>
    </div>
  );
}

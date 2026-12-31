"use client";

import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { isUsd, sources } from "@/lib/finance/destinations";

import { portfolioColumns, type PortfolioColumn, type PortfolioLayoutDraft } from "@/lib/finance/portfolio-layout";

import { submitActivity } from "./actions";

export function ActivityForm({ initialSource, day, instrument }: { initialSource: string; day: string; instrument?: string }) {
  const [source, setSource] = useState(initialSource);
  const [mode, setMode] = useState(instrument ? "quote" : "file");
  const [result, setResult] = useState<Awaited<ReturnType<typeof submitActivity>>>();
  const [busy, setBusy] = useState(false);
  const [layout, setLayout] = useState<PortfolioLayoutDraft>();
  const [editingLayout, setEditingLayout] = useState(false);
  const currency = isUsd(source) ? "USD" : "INR";

  function resetLayout() {
    setLayout(undefined);
    setEditingLayout(false);
    setResult(undefined);
  }

  async function process(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const intent = submitter instanceof HTMLButtonElement ? submitter.value : "";
    const requested = mode === "file" && layout && editingLayout ? {
      sheet: layout.sheet, headerRow: layout.headerRow, lastRow: layout.lastRow, stopAt: layout.stopAt || (layout.columns.length ? "" : undefined),
      mapping: layout.columns.length ? layout.mapping : undefined
    } : undefined;

    setBusy(true);
    try {
      const next = await submitActivity(data, intent ? undefined : result?.token, requested,
        intent === "inspect" || intent === "remember" ? intent : undefined);
      if (next.layout) setLayout(next.layout);
      if (intent === "inspect" || (next.error && next.layout && !next.token)) setEditingLayout(true);
      setResult(next);
    } catch {
      setResult({ error: "Could not process this activity. Check the file and try again." });
    } finally {
      setBusy(false);
    }
  }

  return <form className="space-y-4 text-sm" onChange={() => setResult(undefined)} onSubmit={process}>
    <fieldset disabled={busy} className="grid min-w-0 items-end gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <label>Source<Select name="source" value={source} onChange={(e) => { setSource(e.target.value); resetLayout(); }}>
        {Object.entries(sources).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </Select></label>
      <label>Activity<Select name="action" value={mode} onChange={(e) => { setMode(e.target.value); resetLayout(); }}>
        <option value="file">Import file</option><option value="buy">Buy / SIP / vest</option>
        <option value="sell">Sell / redeem</option><option value="opening">Opening units</option>
        <option value="quote">Update price / NAV</option>
      </Select></label>
      {mode === "file" ? <label>CSV or Excel<Input name="file" type="file" accept=".csv,.xls,.xlsx" onChange={resetLayout} required /></label> : <>
        <label>Date<Input name="date" type="date" defaultValue={day} required /></label>
        <label>Symbol or fund name<Input name="instrument" key={source} defaultValue={source === initialSource && instrument ? instrument : source === "schwab" ? "CSCO" : ""} required /></label>
        {mode !== "quote" && <label>Units<Input name="units" inputMode="decimal" required /></label>}
        <label>{mode === "quote" ? "Price / NAV" : "Trade price (optional)"} · {currency}<Input name="price" inputMode="decimal" required={mode === "quote"} /></label>
        {mode === "quote" && isUsd(source) && <label>INR per USD<Input name="usdInr" inputMode="decimal" required /></label>}
        {mode !== "quote" && <label>Trade ID (optional)<Input name="reference" /></label>}
      </>}
    </fieldset>
    {mode === "file" && <div className="space-y-1 text-muted-foreground">
      <p>{currency} · <a className="text-primary underline" href="/portfolio-template.csv" download>Download CSV template</a></p>
      <p>Date, Symbol or Scheme, Action, Units, Price, USD/INR, Trade ID. Use YYYY-MM-DD or {source === "schwab" ? "MM/DD/YYYY" : "DD/MM/YYYY"}.</p>
      <p>Use Buy, Sell, Opening or Quote. For quotes leave units blank and include the price{isUsd(source) && " and USD/INR"}. Give identical fills distinct trade IDs.</p>
    </div>}
    {mode === "file" && <>
      {layout?.saved && !editingLayout && <p role="status" className="text-muted-foreground">Using saved layout for {layout.sheet}.</p>}
      {layout?.unmatched && <p className="text-muted-foreground">This file differs from your saved layouts. Check the detected columns before confirming.</p>}
      {!editingLayout && <Button type="submit" value="inspect" variant="outline" disabled={busy}>Configure layout</Button>}
      {editingLayout && layout && <fieldset disabled={busy} className="space-y-4 rounded-md border p-4">
        <legend className="px-1 font-medium">File layout</legend>
        <div className="grid items-end gap-3 sm:grid-cols-2">
          <label>Worksheet<Select value={layout.sheet} onChange={event => setLayout({
            ...layout, sheet: event.target.value, headerRow: undefined, columns: [], mapping: {}, lastRow: undefined, stopAt: "", saved: false
          })}>{layout.sheets.map(sheet => <option key={sheet}>{sheet}</option>)}</Select></label>
          <label>Header row<Input type="number" min="1" max="5020" placeholder="Detect automatically" value={layout.headerRow ?? ""}
            onChange={event => setLayout({ ...layout, headerRow: event.target.valueAsNumber || undefined, columns: [], mapping: {}, saved: false })} /></label>
          <label>Last data row for this file<Input type="number" min="2" max="5020" placeholder="Optional" value={layout.lastRow ?? ""}
            onChange={event => setLayout({ ...layout, lastRow: event.target.valueAsNumber || undefined })} /></label>
          <label>Stop before row containing only this text<Input maxLength={160} placeholder="Optional, e.g. Disclaimer:-" value={layout.stopAt}
            onChange={event => setLayout({ ...layout, stopAt: event.target.value, saved: false })} /></label>
        </div>
        {layout.columns.length ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {(Object.entries(portfolioColumns) as [PortfolioColumn, string][]).map(([field, label]) => <label key={field}>
            {label}<Select value={layout.mapping[field] ?? ""} onChange={event => setLayout({
              ...layout, saved: false, mapping: { ...layout.mapping, [field]: event.target.value === "" ? undefined : Number(event.target.value) }
            })}>
              <option value="">Unmapped</option>
              {layout.columns.map(column => <option key={column.index} value={column.index}>{column.label} (column {column.index + 1})</option>)}
            </Select>
          </label>)}
        </div> : <Button type="submit" value="inspect" variant="outline">Read columns</Button>}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" value="remember" variant="outline" disabled={!layout.columns.length}>Remember this layout</Button>
          <Button type="button" variant="ghost" onClick={resetLayout}>Use automatic layout</Button>
        </div>
        <p className="text-muted-foreground">Saved layouts match the worksheet and its headers. Last data row applies only to this file. Use stop text for a footer that moves.</p>
      </fieldset>}
      {result?.remembered && <p role="status" className="text-primary">Layout saved. Preview the activity when you’re ready to import.</p>}
    </>}
    {mode === "opening" && <p>Enter existing units once, before the earliest trades you plan to import. Opening units are added to purchases.</p>}
    {result?.error && <p role="alert" className="text-destructive">{result.error}</p>}
    {result?.saved && <p role="status" className="text-primary">Saved {result.saved} entries. Choose the activity month to see them.</p>}
    {result?.preview && <div className="space-y-2">
      <p className="font-semibold">{result.preview.length} new · {result.skipped} already recorded · {currency}</p>
      <p>Check for overlapping opening balances and manual fund allocations. Each purchase should appear only once.</p>
      <div className="max-h-64 overflow-auto rounded-md border">
        <table className="w-full whitespace-nowrap text-left tabular-nums">
          <thead className="sticky top-0 bg-secondary"><tr>{["Date", "Instrument", "Action", "Units", "Price", "USD/INR"].map((title) => <th className="p-2" key={title}>{title}</th>)}</tr></thead>
          <tbody>{result.preview.map((row, index) => <tr key={index} className="border-t">
            {[row.date, row.instrument, row.action, row.units, row.price, row.fx].map((value, i) => <td className="p-2" key={i}>{value ?? "—"}</td>)}
          </tr>)}</tbody>
        </table>
      </div>
    </div>}
    <Button disabled={busy} type="submit">{busy ? "Working…" : result?.preview ? "Confirm activity" : "Preview activity"}</Button>
  </form>;
}

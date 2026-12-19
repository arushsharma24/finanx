"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { isUsd, sources } from "@/lib/finance/destinations";

import { submitActivity } from "./actions";

export function ActivityForm({ initialSource, day, instrument }: { initialSource: string; day: string; instrument?: string }) {
  const [source, setSource] = useState(initialSource);
  const [mode, setMode] = useState(instrument ? "quote" : "file");
  const [result, setResult] = useState<Awaited<ReturnType<typeof submitActivity>>>();
  const [busy, setBusy] = useState(false);
  const currency = isUsd(source) ? "USD" : "INR";
  return <form className="space-y-4 text-sm" onChange={() => setResult(undefined)} onSubmit={async (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    try { setResult(await submitActivity(data, result?.token)); }
    catch { setResult({ error: "Could not process this activity. Check the file and try again." }); }
    finally { setBusy(false); }
  }}>
    <fieldset disabled={busy} className="grid min-w-0 items-end gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <label>Source<Select name="source" value={source} onChange={(e) => setSource(e.target.value)}>
        {Object.entries(sources).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </Select></label>
      <label>Activity<Select name="action" value={mode} onChange={(e) => setMode(e.target.value)}>
        <option value="file">Import file</option><option value="buy">Buy / SIP / vest</option>
        <option value="sell">Sell / redeem</option><option value="opening">Opening units</option>
        <option value="quote">Update price / NAV</option>
      </Select></label>
      {mode === "file" ? <label>CSV or Excel<Input name="file" type="file" accept=".csv,.xls,.xlsx" required /></label> : <>
        <label>Date<Input name="date" type="date" defaultValue={day} required /></label>
        <label>Symbol or fund name<Input name="instrument" key={source} defaultValue={source === initialSource && instrument ? instrument : source === "schwab" ? "CSCO" : ""} required /></label>
        {mode !== "quote" && <label>Units<Input name="units" inputMode="decimal" required /></label>}
        <label>{mode === "quote" ? "Price / NAV" : "Trade price (optional)"} · {currency}<Input name="price" inputMode="decimal" required={mode === "quote"} /></label>
        {mode === "quote" && isUsd(source) && <label>INR per USD<Input name="usdInr" inputMode="decimal" required /></label>}
        {mode !== "quote" && <label>Trade ID (optional)<Input name="reference" /></label>}
      </>}
    </fieldset>
    {mode === "file" && <div className="space-y-1 text-muted-foreground">
      <p>First sheet · {currency} · <a className="text-primary underline" href="/portfolio-template.csv" download>Download CSV template</a></p>
      <p>Date, Symbol or Scheme, Action, Units, Price, USD/INR, Trade ID. Use YYYY-MM-DD or {source === "schwab" ? "MM/DD/YYYY" : "DD/MM/YYYY"}.</p>
      <p>Use Buy, Sell, Opening or Quote. For quotes leave units blank and include the price{isUsd(source) && " and USD/INR"}. Give identical fills distinct trade IDs.</p>
    </div>}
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

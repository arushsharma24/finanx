"use client";

import { useState, useTransition } from "react";

import { suggestMapping } from "@/app/import/assistant-actions";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { importMappingFields, type ImportColumnMapping } from "@/lib/finance/import-columns";

export function ImportMappingFields({ headers, mapping, spreadsheet, investment = false, assistant = false }: {
  headers: string[];
  mapping?: ImportColumnMapping;
  spreadsheet: boolean;
  investment?: boolean;
  assistant?: boolean;
}) {
  const [pending, run] = useTransition();
  const [proposal, setProposal] = useState<Record<string, string>>();
  const [status, setStatus] = useState("");
  const [chosen, setChosen] = useState<ImportColumnMapping>();

  function requestMapping() {
    run(async () => {
      setStatus("");
      try {
        const response = await suggestMapping(headers);
        if ("result" in response) setProposal(response.result);
        else setStatus(response.error);
      } catch {
        setStatus("Could not suggest a mapping. Continue manually.");
      }
    });
  }

  return (
    <>
      {assistant && spreadsheet && !investment && (
        <div className="space-y-2 rounded-md border p-3 text-sm md:col-span-2">
          <p className="text-muted-foreground">Local AI can suggest a mapping from the column headings alone. Check the date order and amount signs separately.</p>
          {proposal ? (
            <>
              <dl className="grid gap-1 sm:grid-cols-2">
                {Object.entries(proposal).map(([field, header]) => (
                  <div key={field} className="flex gap-2"><dt className="font-semibold capitalize">{field}</dt><dd className="break-all">{header}</dd></div>
                ))}
              </dl>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" onClick={() => {
                  setChosen(proposal);
                  setProposal(undefined);
                  setStatus("Column selections replaced. Review the fields below before building the preview.");
                }}>Use suggested columns</Button>
                <Button type="button" size="sm" variant="outline" onClick={() => setProposal(undefined)}>Dismiss</Button>
              </div>
            </>
          ) : (
            <Button type="button" variant="outline" size="sm" onClick={requestMapping} disabled={pending}>
              {pending ? "Reading headings…" : "Suggest columns with local AI"}
            </Button>
          )}
          {status && <p role="status">{status}</p>}
        </div>
      )}
      {investment && (
        <p className="text-sm text-muted-foreground sm:col-span-2">
          Map amounts in INR. Supported activities include SIP, lump sum, buy, sell, redemption, deposit, and withdrawal.
        </p>
      )}
      {importMappingFields.filter((field) => (field === "investmentActivity" ? investment : field !== "direction" || !investment)).map((field) => (
        <label className="space-y-2" key={field}>
          <span className="text-sm font-medium capitalize">{field === "investmentActivity" ? "Investment activity" : field}</span>
          <Select value={(chosen ?? mapping)?.[field] ?? ""} name={field}
            onChange={event => setChosen({ ...(chosen ?? mapping), [field]: event.target.value })}>
            <option value="">Not mapped</option>
            {Array.from(new Set(headers)).map((header) => <option key={header} value={header}>{header}</option>)}
          </Select>
        </label>
      ))}
      {spreadsheet && (
        <>
          <label className="space-y-2">
            <span className="text-sm font-medium">Spreadsheet date order</span>
            <Select name="dateOrder" defaultValue={mapping?.dateOrder ?? "DMY"}>
              <option value="DMY">Day / month / year</option>
              <option value="MDY">Month / day / year</option>
            </Select>
          </label>
          {!investment && <label className="flex items-center gap-2 text-sm">
            <input name="positiveIsCredit" type="checkbox" defaultChecked={mapping?.positiveIsCredit} />
            Positive signed amounts are credits
          </label>}
        </>
      )}
    </>
  );
}

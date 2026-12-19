"use client";

import { useActionState } from "react";

import { testAccountMapping, type AccountMappingResult } from "@/app/accounts/[id]/imports/actions";
import { ImportMappingFields } from "@/components/finance/import-mapping-fields";
import { Button } from "@/components/ui/button";
import type { ImportColumnMapping } from "@/lib/finance/import-columns";
import { formatCurrency, formatDateLabel } from "@/lib/utils";

export function AccountMappingEditor({ accountId, sampleId, headers, mapping, investment }: {
  accountId: string;
  sampleId: string;
  headers: string[];
  mapping?: ImportColumnMapping;
  investment: boolean;
}) {
  const [result, action, pending] = useActionState(testAccountMapping.bind(null, accountId, sampleId), {} as AccountMappingResult);
  const current = result.mapping ?? mapping;

  return (
    <div className="space-y-4">
      <form action={action} className="grid gap-3 sm:grid-cols-2">
        <ImportMappingFields key={JSON.stringify(current)} headers={headers} mapping={current} spreadsheet investment={investment} />
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <Button type="submit" name="intent" value="test" variant="secondary" disabled={pending}>Test mapping</Button>
          <Button type="submit" name="intent" value="save" disabled={pending}>Save mapping</Button>
        </div>
      </form>

      <div aria-live="polite" className="space-y-3 text-sm">
        {result.error && <p className="text-destructive">{result.error}</p>}
        {result.saved && <p>Mapping saved for future uploads with these columns.</p>}
        {result.totals && (
          <>
            <p>{result.count} parsed · {result.skipped} skipped · {formatCurrency(result.totals.debits)} debits · {formatCurrency(result.totals.credits)} credits</p>
            {result.rows?.length ? (
              <div className="overflow-auto rounded-md border">
                <table className="w-full text-left">
                  <thead className="bg-muted">
                    <tr><th className="p-2">Date</th><th className="p-2">Description</th><th className="p-2">Direction</th><th className="p-2 text-right">Amount</th></tr>
                  </thead>
                  <tbody className="divide-y">
                    {result.rows.map((row, index) => (
                      <tr key={index}>
                        <td className="whitespace-nowrap p-2">{formatDateLabel(row.date)}</td>
                        <td className="p-2">{row.rawDescription}</td>
                        <td className="p-2">{row.direction === "inflow" ? "Credit" : "Debit"}</td>
                        <td className="p-2 text-right">{formatCurrency(row.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            {result.issues?.length ? (
              <ul className="space-y-1 text-destructive">
                {result.issues.map(({ row, reason }) => <li key={row}>Data row {row} · {reason}</li>)}
              </ul>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

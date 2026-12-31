import Link from "next/link";
import type { StatementImport } from "@prisma/client";

import { summarizeImportMonths, summarizeImportRows, type ImportMetadata } from "@/lib/finance/import";
import { createMonthPeriod } from "@/lib/finance/period";
import { formatCurrency, formatDateLabel, toTitleCase } from "@/lib/utils";

type ReceiptRow = { transactionId?: string; month?: string; location: string; description: string; amount: string; outcome: string; skipped: boolean; group?: string };
const pageSize = 30;

export function StatementReceipt({
  statement, ledgerCount, metadata, month, batch, page, view
}: {
  statement: StatementImport;
  ledgerCount: number;
  metadata: ImportMetadata;
  month: string;
  batch?: string;
  page?: string;
  view?: string;
}) {
  const parsed = metadata.previewRows ?? [];
  const confirmed = statement.importStatus === "imported";
  const omitted = metadata.confirmation ? new Set(metadata.confirmation.skippedDuplicateIndexes) : undefined;
  const isDuplicate = confirmed
    ? omitted ? (_row: (typeof parsed)[number], index: number) => omitted.has(index) : undefined
    : (row: (typeof parsed)[number]) => row.duplicate;
  const reconciliation = metadata.reconciliation;
  const observations = new Map(metadata.confirmation?.observations?.map((row) => [row.index, row.transactionId]));
  const refunds = new Map(metadata.confirmation?.refunds?.map(row => [row.index, row.purchaseId]));
  const months = summarizeImportMonths(parsed, isDuplicate);
  const added = omitted ? parsed.filter((_, index) => !omitted.has(index)) : undefined;
  const duplicateCount = confirmed ? omitted?.size ?? Math.max(0, statement.parsedTransactionCount - ledgerCount)
    : parsed.filter((row) => row.duplicate).length;
  const duplicateReason = confirmed ? "Matched an existing ledger row" : "Matches an existing ledger row";
  const rows: ReceiptRow[] = parsed.map((row, index) => {
    const skipped = isDuplicate?.(row, index) ?? false;
    return {
      transactionId: confirmed ? observations.get(index) ?? refunds.get(index) : reconciliation?.rows[index]?.transactionId,
      month: row.date.slice(0, 7),
      location: row.dataRow ? `Data row ${row.dataRow}` : `Parsed row ${index + 1}`,
      description: `${formatDateLabel(row.date)} · ${row.rawDescription} · ${toTitleCase(row.type)}`,
      amount: (row.direction === "inflow" ? "+" : "−") + formatCurrency(row.amount),
      outcome: reconciliation?.rows[index]?.status === "ambiguous" ? "Review possible match" : skipped ? duplicateReason : refunds.has(index) ? "View original purchase" : confirmed && omitted ? "Added" : "Parsed",
      skipped,
      group: skipped ? duplicateReason : undefined
    };
  });
  for (const issue of metadata.rowIssues ?? []) {
    const values = metadata.rows[issue.row - 1]?.filter((value) => value.trim()).slice(0, 6);
    rows.push({
      location: `Data row ${issue.row}`, description: values?.join(" · ") || "Empty row",
      amount: "", outcome: issue.reason, skipped: true,
      group: issue.reason.split(" “")[0].replace(/\.$/, "")
    });
  }
  for (const issue of metadata.sourceIssues ?? []) {
    rows.push({
      location: `PDF page ${issue.page}, text line ${issue.line}`, description: issue.text,
      amount: "", outcome: issue.reason, skipped: true, group: issue.reason
    });
  }

  const grouped = new Map<string, number>();
  for (const row of rows) {
    if (row.group) grouped.set(row.group, (grouped.get(row.group) ?? 0) + 1);
  }
  const knownErrors = (metadata.rowIssues?.length ?? 0) + (metadata.sourceIssues?.length ?? 0);
  const undocumented = Math.max(0, Math.max(statement.errorCount, metadata.sourceSkipped ?? 0) - knownErrors);
  const skippedOnly = view === "skipped";
  const visible = skippedOnly ? rows.filter((row) => row.skipped) : rows;
  const last = Math.max(1, Math.ceil(visible.length / pageSize));
  const pageNumber = Math.min(last, Math.max(1, Number.parseInt(page ?? "1", 10) || 1));
  function href(nextPage: number, skipped: boolean) {
    return {
      pathname: "/import" as const,
      query: { importId: statement.id, batch, month, receiptPage: nextPage, receiptView: skipped ? "skipped" : undefined },
      hash: "statement-receipt"
    };
  }
  const linkStyle = "font-medium text-primary underline underline-offset-4";

  return (
    <section className="space-y-4 scroll-mt-4" id="statement-receipt">
      <div>
        <h3 className="text-lg font-bold">{confirmed ? "Statement receipt" : "Statement preview"}</h3>
        <p className="text-sm text-muted-foreground">
          {confirmed ? `${added?.length ?? ledgerCount} rows added` : `${parsed.length} rows parsed`}
          {" · "}{Math.max(statement.errorCount, metadata.sourceSkipped ?? 0)} unreadable rows
          {" · "}{duplicateCount} {confirmed ? "duplicates skipped" : "duplicate matches"}
        </p>
        {confirmed && (
          <Link className={linkStyle} href={{ pathname: "/transactions", query: { statement: statement.id }, hash: "transaction-ledger" }}>
            View this statement’s ledger entries
          </Link>
        )}
      </div>

      {statement.rangeStart && statement.rangeEnd && reconciliation && (
        <section className="space-y-2 rounded-md border p-3 text-sm">
          <h4 className="font-semibold">Statement reconciliation</h4>
          <p>{statement.rangeStart} to {statement.rangeEnd}</p>
          <p>{reconciliation.rows.filter(({ status }) => status === "matched").length} matched · {reconciliation.rows.filter(({ status }) => status === "new").length} new · {reconciliation.rows.filter(({ status }) => status === "ambiguous").length} ambiguous · {reconciliation.ledgerOnly.length} ledger-only</p>
          {reconciliation.ledgerOnly.length > 0 && <details>
            <summary className="cursor-pointer">Show ledger-only rows retained</summary>
            <ul className="mt-2 space-y-1">{reconciliation.ledgerOnly.map((id) => <li key={id}>{reconciliation.labels[id]}</li>)}</ul>
          </details>}
        </section>
      )}
      {parsed.length > 0 && (
        <dl className="grid gap-3 rounded-md border p-3 text-sm sm:grid-cols-2">
          {[
            { label: "All parsed rows", totals: summarizeImportRows(parsed) },
            ...(added ? [{ label: "Added at confirmation", totals: summarizeImportRows(added) }]
              : !confirmed && reconciliation ? [{ label: "New rows", totals: summarizeImportRows(parsed.filter((_, index) => reconciliation.rows[index]?.status === "new")) }] : [])
          ].map(({ label, totals }) => (
            <div key={label}>
              <dt className="font-semibold">{label}</dt>
              <dd className="tabular-nums">{formatCurrency(totals.debits)} debits · {formatCurrency(totals.credits)} credits</dd>
              <dd className="tabular-nums text-muted-foreground">{formatCurrency(Math.abs(totals.netDebit))} net {totals.netDebit >= 0 ? "debit" : "credit"}</dd>
            </div>
          ))}
        </dl>
      )}

      {months.length > 1 && (
        <section aria-labelledby="statement-months" className="space-y-2">
          <h4 id="statement-months" className="font-semibold">Statement by transaction month</h4>
          <p className="text-sm text-muted-foreground">
            Debits and credits include all parsed rows. A month appears when the statement has a parsed transaction in it.
          </p>
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full divide-y whitespace-nowrap text-right text-sm tabular-nums">
              <thead className="bg-secondary/50">
                <tr>
                  <th scope="col" className="p-2 text-left">Month</th>
                  <th scope="col" className="p-2">Parsed</th>
                  <th scope="col" className="p-2">{confirmed ? "Duplicates skipped" : "Existing matches"}</th>
                  <th scope="col" className="p-2">{confirmed ? "Added" : "New rows"}</th>
                  <th scope="col" className="p-2">Debits</th>
                  <th scope="col" className="p-2">Credits</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {months.map((group) => (
                  <tr key={group.month}>
                    <th scope="row" className="p-2 text-left font-medium">{createMonthPeriod(group.month).label}</th>
                    <td className="p-2">{group.count}</td>
                    <td className="p-2">{group.duplicates ?? "—"}</td>
                    <td className="p-2">{group.additions ?? "—"}</td>
                    <td className="p-2">{formatCurrency(group.debits)}</td>
                    <td className="p-2">{formatCurrency(group.credits)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {(grouped.size > 0 || undocumented > 0 || (confirmed && !omitted && duplicateCount > 0)) && (
        <div className="rounded-md border p-3 text-sm">
          <h4 className="font-semibold">{confirmed ? "Why rows were skipped" : "Rows to review"}</h4>
          <ul className="mt-2 space-y-1">
            {[...grouped].sort((left, right) => right[1] - left[1]).map(([reason, count]) => (
              <li key={reason}><span className="font-semibold tabular-nums">{count}</span> · {reason}</li>
            ))}
            {undocumented > 0 && <li>{undocumented} unreadable rows without saved details. Re-upload the statement for current diagnostics.</li>}
            {confirmed && !omitted && duplicateCount > 0 && <li>This older import recorded {duplicateCount} duplicate skips without identifying the individual rows.</li>}
          </ul>
        </div>
      )}

      {rows.length > 0 && (
        <>
          <nav aria-label="Statement rows" className="flex gap-4 text-sm">
            <Link aria-current={!skippedOnly ? "page" : undefined} className={linkStyle} href={href(1, false)}>All rows</Link>
            <Link aria-current={skippedOnly ? "page" : undefined} className={linkStyle} href={href(1, true)}>{confirmed ? "Skipped rows" : "Rows to review"}</Link>
          </nav>
          {visible.length > 0 ? (
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full divide-y text-sm">
                <thead className="bg-secondary/50">
                  <tr><th className="p-2 text-left">Source</th><th className="p-2 text-left">Statement details</th><th className="p-2 text-right">Amount</th><th className="p-2 text-left">Outcome</th></tr>
                </thead>
                <tbody className="divide-y">
                  {visible.slice((pageNumber - 1) * pageSize, pageNumber * pageSize).map((row) => (
                    <tr key={row.location}>
                      <td className="whitespace-nowrap p-2 align-top">{row.location}</td>
                      <td className="max-w-xs break-words p-2 align-top">{row.description}</td>
                      <td className="whitespace-nowrap p-2 text-right align-top tabular-nums">{row.amount || "—"}</td>
                      <td className={`p-2 align-top ${row.skipped ? "text-destructive" : ""}`}>{row.transactionId ? <Link className={linkStyle} href={{ pathname: "/transactions", query: { month: row.outcome === "View original purchase" ? undefined : row.month, edit: row.transactionId }, hash: "edit-transaction" }}>{row.outcome}</Link> : row.outcome}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="text-sm text-muted-foreground">No row details for this view.</p>}
          {last > 1 && (
            <nav aria-label="Receipt pages" className="flex items-center gap-4 text-sm">
              {pageNumber > 1 && <Link className={linkStyle} href={href(pageNumber - 1, skippedOnly)}>Previous</Link>}
              <span>Page {pageNumber} of {last}</span>
              {pageNumber < last && <Link className={linkStyle} href={href(pageNumber + 1, skippedOnly)}>Next</Link>}
            </nav>
          )}
        </>
      )}
    </section>
  );
}

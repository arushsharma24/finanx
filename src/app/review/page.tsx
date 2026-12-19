import Link from "next/link";

import { MonthPicker } from "@/components/finance/month-picker";
import { AppShell } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { getFinanceSummaryInput, getMonthOptions } from "@/lib/finance/queries";
import { computeContributions, headlineMetrics, sumContributions, validTypeForDirection } from "@/lib/finance/contributions";
import { sources } from "@/lib/finance/destinations";
import { getDashboardCoverage, resolveImportMonth } from "@/lib/finance/import-coverage";
import { proposalMetrics, purposeQuestion } from "@/lib/finance/metric-review";
import { createMonthPeriod, formatMonthValue } from "@/lib/finance/period";
import { getTypeConflicts, getTypePreview, projectTypeChanges } from "@/lib/finance/type-review";
import type { readTypeChange } from "@/lib/finance/type-review";
import { prisma } from "@/lib/prisma";
import { formatCurrency, formatDateLabel, formatSignedCurrency, toTitleCase } from "@/lib/utils";

import { applyTypePreview, dismissRepayment, undoTypePreview, unlinkRepayment } from "./actions";

const types = ["expense", "income", "investment", "transfer", "reimbursement", "split_settlement", "refund", "adjustment", "unknown"];

type HistoryEntry = { id: string; prior: ReturnType<typeof readTypeChange>; current: ReturnType<typeof readTypeChange> };

export default async function ReviewPage({ searchParams }: {
  searchParams: Promise<{ month?: string; metric?: string; selected?: string | string[]; transaction?: string; type?: string; destination?: string; notice?: string; applied?: string; remember?: string }>;
}) {
  const params = await searchParams;
  const { selected: month, current } = resolveImportMonth(params.month);
  const selected = (Array.isArray(params.selected) ? params.selected : params.selected ? [params.selected] : []);
  const metric = headlineMetrics.find((value) => value === params.metric);
  const transaction = typeof params.transaction === "string" ? params.transaction : undefined;
  const type = typeof params.type === "string" ? params.type : undefined;
  const destination = typeof params.destination === "string" ? params.destination : undefined;
  const period = createMonthPeriod(month);
  const date = { gte: period.startDate, lte: period.endDate };
  const [row, proposals, batches, preview, input, links, monthOptions] = await Promise.all([
    transaction ? prisma.transaction.findUnique({ where: { id: transaction }, include: { account: true } }) : null,
    transaction ? [] : getTypeConflicts(month),
    transaction ? [] : prisma.transactionTypeChange.findMany({ where: { month }, orderBy: { createdAt: "desc" } }),
    transaction && type ? getTypePreview(month, { kind: "transaction", id: transaction, type, destination, remember: params.remember === "1" })
      : selected.length ? getTypePreview(month, { kind: "conflicts", ids: selected }) : null,
    transaction ? null : getFinanceSummaryInput(period),
    prisma.repaymentLink.findMany({
      where: transaction ? { OR: [{ bankId: transaction }, { cardId: transaction }] } : { OR: [{ bank: { date } }, { card: { date } }] },
      include: { bank: { include: { account: true } }, card: { include: { account: true } } }
    }),
    transaction ? [] : getMonthOptions({ selected: month, current })
  ]);
  const history = batches.map((batch) => ({ ...batch, entries: JSON.parse(batch.changes) as HistoryEntry[] }));
  const historyIds = [...new Set(history.flatMap(({ entries }) => entries.map(({ id }) => id)))];
  const [historyRows, savedRules] = history.length ? await Promise.all([
    prisma.transaction.findMany({ where: { id: { in: historyIds } },
      select: { id: true, date: true, rawDescription: true, displayName: true, amount: true, account: { select: { name: true } } } }),
    prisma.scopedTypeRule.findMany({ where: { batchId: { in: history.map(({ id }) => id) } }, select: { batchId: true } })
  ]) : [[], []];
  const historyRowsById = new Map(historyRows.map((item) => [item.id, item]));
  const batchesWithRules = new Set(savedRules.map(({ batchId }) => batchId));
  const before = input ? sumContributions(computeContributions(input)) : null;
  const relevant = proposals.filter((proposal) => !metric || proposalMetrics(proposal, month).includes(metric)).map((proposal) => {
    const edits = new Map(proposal.edits.map(({ row, type }) => [row.id, { type, investmentDestination: null }]));
    const after = input ? sumContributions(computeContributions(projectTypeChanges(input, edits))) : null;
    const impacts = before && after ? headlineMetrics.map((key) => ({ key, paise: after[key] - before[key] })).filter(({ paise }) => paise) : [];
    const magnitude = Math.max(0, ...impacts.map(({ paise }) => Math.abs(paise)));
    return { ...proposal, impacts, magnitude };
  }).sort((a, b) => b.magnitude - a.magnitude);
  const proposed = new Set(relevant.flatMap(({ edits }) => edits.map(({ row }) => row.id)));
  const unresolved = (input?.transactions ?? []).flatMap((row) => {
    const question = purposeQuestion(row);
    if (proposed.has(row.id) || !question || !validTypeForDirection(row.type, row.direction) || (metric && !question.metrics.includes(metric))) return [];
    return [{ row, ...question }];
  }).sort((a, b) => Number(b.row.amount) - Number(a.row.amount));
  const evidence = input ? await getDashboardCoverage([month], input.transactions) : null;
  const gaps = (evidence?.get(month) ?? []).filter((source) =>
    source.tracked && source.roles.length > 0 && (!metric || source.roles.includes(metric))
    && source.status !== "reviewed" && source.status !== "no_activity");

  return (
    <AppShell pathname="/review">
      <div className="space-y-6">
        <Card>
          <CardHeader className="flex flex-wrap items-start gap-4 sm:flex-row sm:justify-between">
            <div>
              <CardTitle className="text-2xl font-extrabold">{row ? "Change transaction type" : "Review totals"}</CardTitle>
              <CardDescription>{createMonthPeriod(month).label}{metric && ` · ${toTitleCase(metric)}`}</CardDescription>
              {!transaction && <nav aria-label="Review metric" className="mt-3 flex flex-wrap gap-3 text-sm text-primary">
                <Link className="underline" aria-current={!metric ? "page" : undefined} href={{ pathname: "/review", query: { month } }}>All totals</Link>
                {headlineMetrics.map((key) => <Link key={key} className="underline" aria-current={metric === key ? "page" : undefined}
                  href={{ pathname: "/review", query: { month, metric: key } }}>{toTitleCase(key)}</Link>)}
              </nav>}
              <div className="mt-3 flex flex-wrap gap-4 text-sm font-medium text-primary">
                <Link className="underline" href={{ pathname: "/dashboard", query: { month } }}>Overview</Link>
                <Link className="underline" href="/categorize">Add category detail</Link>
              <Link className="text-sm font-medium text-primary underline" href="/categorize/assistant">AI category assistant</Link>
                {!transaction && <a className="underline" href="#review-history">Review history</a>}
                {row && <Link className="underline" href={{ pathname: "/transactions", query: { month, edit: row.id }, hash: "edit-transaction" }}>Transaction details</Link>}
              </div>
            </div>
            {!transaction && <MonthPicker key={month} month={month} options={monthOptions} />}
          </CardHeader>
          {(params.notice || params.applied) && <CardContent>
            <p role="status" className="text-sm">
              {params.applied ? "Type changes applied." : params.notice === "undone" ? "Previous types restored."
                : params.notice === "stale" ? "The ledger changed. Select the transactions again to refresh the preview."
                : "This change can no longer be undone here because a transaction or its type decision changed."}
            </p>
          </CardContent>}
          {row && !links.length && <CardContent className="space-y-4">
            <p className="text-sm">{row.rawDescription} · {row.account.name} · {formatDateLabel(row.date)} · {formatSignedCurrency(Number(row.amount) * (row.direction === "inflow" ? 1 : -1))}</p>
            <form className="flex flex-wrap items-end gap-3" method="get">
              <input name="month" type="hidden" value={month} />
              <input name="transaction" type="hidden" value={row.id} />
              <label className="space-y-1 text-sm font-medium">
                <span>New type</span>
                <Select name="type" defaultValue={type ?? row.type}>
                  {types.filter((value) => validTypeForDirection(value, row.direction)).map((value) => (
                    <option key={value} value={value}>{value === "investment" ? "Mark as investment" : toTitleCase(value)}</option>
                  ))}
                </Select>
              </label>
              <label className="space-y-1 text-sm font-medium">
                <span>Investment destination (optional)</span>
                <datalist id="destinations">{Object.values(sources).map((label) => <option key={label} value={label} />)}</datalist>
                <Input list="destinations" name="destination" defaultValue={destination ?? row.investmentDestination ?? ""} maxLength={120} />
              </label>
              <label className="flex items-center gap-2 py-2 text-sm">
                <input type="checkbox" name="remember" value="1" defaultChecked={params.remember === "1"} />
                Apply to matching entries and remember for future imports
              </label>
              <Button type="submit">Preview decision</Button>
            </form>
          </CardContent>}
        </Card>

        {preview ? (
          <Card>
            <CardHeader><CardTitle>Proposed changes</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <ul className="space-y-2 text-sm">
                {Array.from(preview.edits.values(), ({ row, type, investmentDestination }) => (
                  <li key={row.id}>{formatDateLabel(row.date)} · {row.account.name} · {row.rawDescription} · {toTitleCase(row.type)}{row.type === type ? " confirmed" : ` → ${toTitleCase(type)}`}{investmentDestination ? ` · ${investmentDestination}` : ""}</li>
                ))}
              </ul>
              {preview.rule && <div className="space-y-1 text-sm">
                <p>Remember {toTitleCase(preview.rule.type)} for payee “{preview.rule.payee}” on this account, {preview.rule.direction} only. Applies to {preview.edits.size} existing entries and matching future imports.</p>
                {preview.exceptions.length > 0 && <details>
                  <summary className="cursor-pointer">{preview.exceptions.length} protected entries excluded</summary>
                  <ul>{preview.exceptions.map((entry) => <li key={entry.id}>{formatDateLabel(entry.date)} · {entry.rawDescription} · {toTitleCase(entry.type)}</li>)}</ul>
                </details>}
              </div>}
              {preview.effects.map(({ month, before, after }) => (
                <div key={month} className="overflow-x-auto">
                  <table className="w-full text-sm tabular-nums">
                    <caption className="pb-2 text-left font-medium">{createMonthPeriod(month).label}</caption>
                    <thead><tr className="border-b"><th scope="col" className="py-2 text-left">Metric</th><th scope="col" className="text-right">Recorded</th><th scope="col" className="text-right">Proposed</th><th scope="col" className="text-right">Change</th></tr></thead>
                    <tbody>
                      {[...headlineMetrics, "reimbursed" as const].map((metric) => (
                        <tr key={metric} className="border-b"><th scope="row" className="py-2 text-left font-medium">{toTitleCase(metric)}</th>
                          <td className="text-right">{formatCurrency(before[metric] / 100)}</td>
                          <td className="text-right">{formatCurrency(after[metric] / 100)}</td>
                          <td className="text-right">{formatSignedCurrency((after[metric] - before[metric]) / 100)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
              <form action={applyTypePreview}>
                <input name="month" type="hidden" value={month} />
                <input name="token" type="hidden" value={preview.token} />
                {preview.rule && <input name="remember" type="hidden" value="1" />}
                {row && <><input name="transaction" type="hidden" value={row.id} /><input name="type" type="hidden" value={type} />
                  {destination !== undefined && <input name="destination" type="hidden" value={destination} />}</>}
                {selected.map((id) => <input name="selected" type="hidden" value={id} key={id} />)}
                <Button type="submit">Apply changes</Button>
              </form>
            </CardContent>
          </Card>
        ) : (selected.length > 0 || type) && <p role="status" className="text-sm">This selection is unavailable. Review the transactions and try again.</p>}

        {!transaction && (
          <Card>
            <CardHeader><CardTitle>Suggested corrections & links</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              {relevant.length ? (
                <form method="get" className="space-y-3">
                  <input type="hidden" name="month" value={month} />
                  {metric && <input type="hidden" name="metric" value={metric} />}
                  {relevant.map((proposal) => (
                    <label key={proposal.id + proposal.edits[0].type} className="flex gap-3 rounded-lg border p-3 text-sm">
                      <input type="checkbox" name="selected" value={proposal.id} defaultChecked={selected.includes(proposal.id)} />
                      <span><span className="block font-medium">{formatCurrency(Number(proposal.edits[0].row.amount))} · {formatDateLabel(proposal.edits[0].row.date)}</span>{proposal.reason}
                        {proposal.impacts.length > 0 && <span className="mt-1 block text-muted-foreground">
                          Proposed this month · {proposal.impacts.map(({ key, paise }) => `${toTitleCase(key)} ${formatSignedCurrency(paise / 100)}`).join(" · ")}
                        </span>}
                      </span>
                    </label>
                  ))}
                  <Button type="submit">Preview selected changes</Button>
                </form>
              ) : <p className="text-sm text-muted-foreground">No suggested type corrections for this month.</p>}
              {relevant.filter((proposal) => proposal.id.startsWith("investment:")).map(({ id, edits }) =>
                <Link className="block text-sm text-primary underline" key={id} href={{ pathname: "/review", query: { month, transaction: edits[0].row.id } }}>
                  Review purpose or set a destination · {edits[0].row.rawDescription}
                </Link>)}
              {relevant.some((proposal) => proposal.repayment) && <details className="text-sm">
                <summary className="cursor-pointer">Dismiss incorrect transfer matches</summary>
                {relevant.filter((proposal) => proposal.repayment).map((proposal) => (
                  <form action={dismissRepayment} key={proposal.id} className="mt-2 flex items-center gap-3">
                    <input type="hidden" name="month" value={month} /><input type="hidden" name="proposal" value={proposal.id} />
                    <span>{proposal.reason}</span><Button type="submit" variant="outline" size="sm">Dismiss</Button>
                  </form>
                ))}
              </details>}
              {unresolved.length > 0 && (
                <section className="space-y-2 text-sm">
                  <h3 className="font-bold">Confirm the purpose</h3>
                  <ul className="divide-y">
                    {unresolved.map(({ row, reason, metrics }) => (
                      <li key={row.id} className="py-2">
                        <Link className="font-medium text-primary underline" href={{ pathname: "/review", query: { month, transaction: row.id } }}>
                          {row.displayName ?? row.rawDescription} · {formatSignedCurrency(Number(row.amount) * (row.direction === "inflow" ? 1 : -1))}
                        </Link>
                        <p className="text-muted-foreground">{row.account.name} · {reason} · {metrics.map(toTitleCase).join(", ")}</p>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {gaps.length > 0 && <section className="space-y-2 rounded-lg border p-3 text-sm">
                <h3 className="font-bold">Statement coverage</h3>
                <ul className="list-disc space-y-1 pl-5">
                  {gaps.map((source) => <li key={source.id}>{source.name} · {source.status === "missing" ? "Missing statement" : "Review pending"}</li>)}
                </ul>
                <Link className="text-primary underline" href={{ pathname: "/import", query: { month } }}>Check statements</Link>
              </section>}
            </CardContent>
          </Card>
        )}

        {!transaction && <Card id="transfers">
          <CardHeader><CardTitle>Transfers</CardTitle>
            <CardDescription>Use Transfer for moves between your accounts and for card repayments. Both sides stay outside Earned, Spent and Invested. Card purchases still count. For money from someone else, choose its purpose, such as income, reimbursement or split settlement.</CardDescription>
          </CardHeader>
          <CardContent className="text-sm">
            <Link className="text-primary underline" href={{ pathname: "/transactions", query: { month, type: "transfer" } }}>View all transfer entries</Link>
            {input?.transactions.filter((item) => item.type === "transfer" && !links.some((link) => link.cardId === item.id || link.bankId === item.id)).map((item) =>
              <div key={item.id} className="mt-2 border-t pt-2">
                <Link className="text-primary underline" href={{ pathname: "/review", query: { month, transaction: item.id } }}>
                  {formatDateLabel(item.date)} · {item.account.name} · {item.displayName ?? item.rawDescription}
                </Link> · {formatSignedCurrency(Number(item.amount) * (item.direction === "inflow" ? 1 : -1))} · Unlinked
              </div>)}
          </CardContent>
        </Card>}
        {links.length > 0 && <Card>
          <CardHeader><CardTitle>Linked transfers & repayments</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {links.map((pair) => <form key={pair.id} action={unlinkRepayment} className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <input name="pair" type="hidden" value={pair.id} /><input name="month" type="hidden" value={month} />
              <span>{pair.card.account.type === "credit_card" ? "Card repayment" : "Self-transfer"} · {pair.bank.account.name} ({formatDateLabel(pair.bank.date)}) → {pair.card.account.name} ({formatDateLabel(pair.card.date)}) · {formatCurrency(Number(pair.bank.amount))}</span>
              <Button type="submit" variant="outline" size="sm">Unlink and restore</Button>
            </form>)}
          </CardContent>
        </Card>}
        {!transaction && (
          <Card id="review-history" className="scroll-mt-4">
            <CardHeader>
              <CardTitle>Review history</CardTitle>
              <CardDescription>Type decisions applied from Review while this month was selected. Suggestions refresh when you confirm an import or change the ledger.</CardDescription>
            </CardHeader>
            <CardContent className="divide-y">
              {history.length === 0 && <p className="text-sm text-muted-foreground">No applied review decisions for this month yet.</p>}
              {history.map((batch) => (
                <details key={batch.id} className="py-3 text-sm" open={params.applied === batch.id}>
                  <summary className="cursor-pointer font-semibold">
                    {batch.undoneAt ? "Undone" : "Applied"} · {formatDateLabel(batch.createdAt)} · {batch.entries.length} {batch.entries.length === 1 ? "transaction" : "transactions"}
                    {batchesWithRules.has(batch.id) && " · Rule active"}
                  </summary>
                  <ul className="my-3 space-y-2">
                    {batch.entries.map(({ id, prior, current }) => {
                      const item = historyRowsById.get(id);
                      return <li key={id}>
                        {item ? <>
                          <Link className="font-medium text-primary underline"
                            href={{ pathname: "/transactions", query: { month: formatMonthValue(item.date), edit: id }, hash: "edit-transaction" }}>
                            {item.displayName ?? item.rawDescription}
                          </Link>
                          <span className="text-muted-foreground"> · {item.account.name} · {formatDateLabel(item.date)} · {formatCurrency(Number(item.amount))}</span>
                        </> : "Transaction unavailable"}
                        <span className="block">{toTitleCase(prior.type)}{prior.type === current.type ? " confirmed" : ` → ${toTitleCase(current.type)}`}
                          {current.investmentDestination && ` · ${current.investmentDestination}`}</span>
                      </li>;
                    })}
                  </ul>
                  {batchesWithRules.has(batch.id) && <Link className="mr-4 text-primary underline" href="/rules">View saved rules</Link>}
                  {!batch.undoneAt && <form className="inline-block" action={undoTypePreview}>
                    <input name="month" type="hidden" value={month} />
                    <input name="batch" type="hidden" value={batch.id} />
                    <Button variant="outline" size="sm" type="submit">Undo</Button>
                  </form>}
                </details>
              ))}
            </CardContent>
          </Card>
        )}
      </div>
    </AppShell>
  );
}

import { categoryLabel } from "@/lib/finance/category-paths";
import { loadLedger } from "./load-ledger";
import { DestinationField, DestinationOptions } from "@/components/finance/investment-destination";
import { SettlementLink } from "./settlement-link";
import { EntryForms } from "./entry-forms";
import Link from "next/link";

import { updateTransactionAction } from "@/app/actions";
import { MetricTransactions } from "@/components/finance/metric-transactions";
import { headlineMetrics, toPaise } from "@/lib/finance/contributions";
import { OneOffButton } from "@/components/finance/one-off-button";
import { TransactionBulkTable } from "@/components/finance/transaction-bulk-table";
import { ledgerGroups, TransactionTotals } from "@/components/finance/transaction-totals";
import { AppShell } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { formatCurrency, toTitleCase } from "@/lib/utils";

const transactionTypes = ["expense", "income", "investment", "transfer", "reimbursement", "split_settlement", "refund", "adjustment", "unknown"];

export default async function TransactionsPage({ searchParams }: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params: Record<string, string | undefined> = Object.fromEntries(
    Object.entries((await searchParams) ?? {}).filter((entry): entry is [string, string] => typeof entry[1] === "string")
  );
  const metric = headlineMetrics.find((value) => value === params.metric);
  if (metric) return <MetricTransactions metric={metric} params={params} />;
  const {
    accounts, categories, merchants, monthOptions, statementId, statement, month, ledgerMonth,
    reviewMonth, filters, ledgerQuery, categoryId, transactions, totals, page, pages, editTransaction, fromQueue, expenses, archivedFilter
  } = await loadLedger(params);

  return (
    <AppShell pathname="/transactions">
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Transaction filters</CardTitle>
            <CardDescription>
              {statementId ? (statement ? `Transactions in ${statement.filename}` : "Statement unavailable")
                : "A start or end date overrides the selected month."}
            </CardDescription>
            <Link className="self-start text-sm font-medium text-primary underline" href={{ pathname: "/review", query: { month: reviewMonth } }}>Review totals</Link>
            {statementId && <Link className="self-start text-sm font-medium text-primary underline" href="/transactions">Clear statement filter</Link>}
          </CardHeader>
          <CardContent>
            <form key={ledgerQuery} className="grid items-end gap-3 sm:grid-cols-2 md:grid-cols-4 xl:grid-cols-6" method="get">
              {statementId && <input name="statement" type="hidden" value={statementId} />}
              {statementId ? <input name="month" type="hidden" value={ledgerMonth} /> : (
                <label className="block space-y-1 text-sm font-medium">
                  <span>Month</span>
                  <Select name="month" defaultValue={ledgerMonth}>
                    <option value="all">All dates</option>
                    {monthOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </Select>
                </label>
              )}
              <label className="block space-y-1 text-sm font-medium">
                <span>Start date</span>
                <Input name="start" type="date" defaultValue={params.start} />
              </label>
              <label className="block space-y-1 text-sm font-medium">
                <span>End date</span>
                <Input name="end" type="date" defaultValue={params.end} />
              </label>
              <Select aria-label="Filter by account" defaultValue={params.accountId ?? ""} name="accountId">
                <option value="">All accounts</option>
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </Select>
              <Select aria-label="Filter by category" defaultValue={categoryId ?? ""} name="categoryId">
                <option value="">All categories</option>
                <option value="uncategorized">Uncategorized</option>
                {archivedFilter && <option value={categoryId}>{archivedFilter.name} (archived)</option>}
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </Select>
              <Select aria-label="Filter by type" defaultValue={params.type ?? ""} name="type">
                <option value="">All types</option>
                {transactionTypes.map((type) => (
                  <option key={type} value={type}>
                    {toTitleCase(type)}
                  </option>
                ))}
              </Select>
              <Select aria-label="Filter by direction" defaultValue={params.direction ?? ""} name="direction">
                <option value="">Both directions</option>
                <option value="inflow">Inflow</option>
                <option value="outflow">Outflow</option>
              </Select>
              <Select aria-label="Filter by merchant" defaultValue={params.merchant ?? ""} name="merchant">
                <option value="">All merchants</option>
                {merchants.map((merchant) => <option value={merchant} key={merchant}>{merchant}</option>)}
              </Select>
              <Input aria-label="Search description" defaultValue={params.search ?? ""} name="search" placeholder="Search description" />
              <label className="block space-y-1 text-sm font-medium">
                <span>Minimum amount</span>
                <Input name="minAmount" type="number" min="0" max="999999999999999" step="0.01" defaultValue={params.minAmount} />
              </label>
              <label className="block space-y-1 text-sm font-medium">
                <span>Maximum amount</span>
                <Input name="maxAmount" type="number" min="0" max="999999999999999" step="0.01" defaultValue={params.maxAmount} />
              </label>
              <label className="block space-y-1 text-sm font-medium">
                <span>Group totals by</span>
                <Select name="group" defaultValue={params.group ?? ""}>
                  <option value="">No grouping</option>
                  {Object.entries(ledgerGroups).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </Select>
              </label>
              <label className="flex items-center gap-2 py-2 text-sm font-medium">
                <input defaultChecked={params.uncertain === "1"} name="uncertain" type="checkbox" value="1" />
                Low or medium confidence
              </label>
              <label className="flex items-center gap-2 py-2 text-sm font-medium">
                <input defaultChecked={params.shared === "1"} name="shared" type="checkbox" value="1" />
                Shared only
              </label>
              <div className="flex items-center gap-4 sm:col-span-full">
                <Button type="submit">Apply filters</Button>
                <Link className="text-sm font-medium text-primary underline" href={{ pathname: "/transactions", query: { month: ledgerMonth, statement: statementId } }}>Reset filters</Link>
              </div>
            </form>
          </CardContent>
        </Card>

        <TransactionTotals transactions={totals} group={params.group ?? ""} />

        {editTransaction ? (
          <Card id="edit-transaction" className="scroll-mt-4">
            <CardHeader>
              <CardTitle>Edit transaction</CardTitle>
              <Link className="self-start text-sm font-medium text-primary underline" href={{ pathname: "/review", query: { month: reviewMonth, transaction: editTransaction.id } }}>Preview a type change</Link>
              {editTransaction.type === "investment" && editTransaction.direction === "outflow" &&
                <Link className="self-start text-sm font-medium text-primary underline" href={`/transactions/investments/${editTransaction.id}`}>Fund details</Link>}
              {(editTransaction.isOneOff || (editTransaction.type === "expense" && editTransaction.direction === "outflow" && !editTransaction.excludeFromSpending)) &&
                <OneOffButton id={editTransaction.id} marked={editTransaction.isOneOff} />}
              <CardDescription>If someone paid you back, choose Split Settlement and link the original expense. The credit stays on its bank date and reduces spending in the expense month. A personal share already recorded on that expense prevents a second deduction.</CardDescription>
            </CardHeader>
            <CardContent>
              <form key={editTransaction.id} action={updateTransactionAction} className="grid gap-3 md:grid-cols-2">
                <input name="id" type="hidden" value={editTransaction.id} />
                <input name="returnQuery" type="hidden" value={ledgerQuery} />
                {fromQueue && <input name="returnTo" type="hidden" value="queue" />}
                <label className="block min-w-0 space-y-1 text-sm font-medium">
                  <span>Date</span>
                  <Input defaultValue={new Date(editTransaction.date).toISOString().slice(0, 10)} name="date" required type="date" />
                </label>
                <label className="block min-w-0 space-y-1 text-sm font-medium">
                  <span>Account</span>
                  <Select defaultValue={editTransaction.accountId} name="accountId">
                    {!editTransaction.account.active && <option value={editTransaction.accountId}>{editTransaction.account.name} (inactive)</option>}
                    {accounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.name}
                      </option>
                    ))}
                  </Select>
                </label>
                <label className="block min-w-0 space-y-1 text-sm font-medium">
                  <span>Amount</span>
                  <Input defaultValue={Number(editTransaction.amount)} name="amount" required step="0.01" type="number" />
                </label>
                <label className="block min-w-0 space-y-1 text-sm font-medium">
                  <span>Direction</span>
                  <Select defaultValue={editTransaction.direction} name="direction">
                    <option value="outflow">Outflow</option>
                    <option value="inflow">Inflow</option>
                  </Select>
                </label>
                <label className="block min-w-0 space-y-1 text-sm font-medium md:col-span-2">
                  <span>Display name</span>
                  <Input defaultValue={editTransaction.displayName ?? ""} name="displayName" placeholder="Use original description" />
                </label>
                <label className="block min-w-0 space-y-1 text-sm font-medium md:col-span-2">
                  <span>{editTransaction.sourceFileId ? "Statement description" : "Original description"}</span>
                  <Input defaultValue={editTransaction.rawDescription} name="rawDescription" readOnly={Boolean(editTransaction.sourceFileId)} required />
                </label>
                <label className="block min-w-0 space-y-1 text-sm font-medium">
                  <span>Type</span>
                  <Select defaultValue={editTransaction.type} name="type">
                    {transactionTypes.map((type) => (
                      <option key={type} value={type}>
                        {toTitleCase(type)}
                      </option>
                    ))}
                  </Select>
                </label>
                <label className="block min-w-0 space-y-1 text-sm font-medium">
                  <span>Category</span>
                  <Select defaultValue={editTransaction.categoryId ?? ""} name="categoryId">
                    <option value="">No category yet</option>
                    {editTransaction.category && !editTransaction.category.active && (
                      <option value={editTransaction.category.id}>{editTransaction.category.name} (inactive)</option>
                    )}
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </Select>
                </label>
                {editTransaction.type === "investment" && <>
                  <DestinationOptions />
                  <DestinationField value={editTransaction.investmentDestination} />
                </>}
                <SettlementLink selected={editTransaction.settledExpenseId ?? ""} expenses={expenses.map((expense) => ({
                  id: expense.id,
                  label: [expense.date.toISOString().slice(0, 10), expense.account.name, expense.displayName ?? expense.rawDescription,
                    formatCurrency(Number(expense.amount))].join(" · "),
                  category: categoryLabel(expense.category) ?? "Uncategorized",
                  month: expense.date.toISOString().slice(0, 7),
                  alreadyAdjusted: expense.excludeFromSpending || expense.personalShareAmount != null,
                  remainingPaise: expense.splitSettlements.reduce((total, credit) => total - toPaise(credit.amount), toPaise(expense.amount))
                }))} />
                <label className="flex items-center gap-2 py-2 text-sm font-medium">
                  <input defaultChecked={editTransaction.isShared} name="isShared" type="checkbox" />
                  Shared expense
                </label>
                <label className="block min-w-0 space-y-1 text-sm font-medium">
                  <span>Personal share</span>
                  <Input defaultValue={editTransaction.personalShareAmount?.toString() ?? ""} name="personalShareAmount" step="0.01" type="number" />
                </label>
                <label className="flex items-center gap-2 py-2 text-sm font-medium">
                  <input defaultChecked={editTransaction.excludeFromSpending} name="excludeFromSpending" type="checkbox" />
                  Exclude from spending
                </label>
                <label className="block min-w-0 space-y-1 text-sm font-medium">
                  <span>Exclusion reason</span>
                  <Input defaultValue={editTransaction.excludeReason ?? ""} name="excludeReason" />
                </label>
                <div className="md:col-span-2">
                  <label className="block min-w-0 space-y-1 text-sm font-medium">
                    <span>Notes</span>
                    <Textarea defaultValue={editTransaction.notes ?? ""} name="notes" />
                  </label>
                </div>
                <div className="flex items-center gap-4 md:col-span-2">
                  <Button type="submit">Save changes</Button>
                  <Link className="text-sm font-medium text-primary" href={fromQueue
                    ? { pathname: "/categorize", query: { transaction: editTransaction.id } }
                    : { pathname: "/transactions", query: { ...filters, month: ledgerMonth } }}>Cancel</Link>
                </div>
              </form>
            </CardContent>
          </Card>
        ) : null}

        <Card id="transaction-ledger" className="scroll-mt-4">
          <CardHeader>
            <CardTitle>Transaction ledger</CardTitle>
            {statement && (
              <Link className="self-start text-sm font-medium text-primary underline"
                href={{ pathname: "/import", query: { importId: statement.id, batch: statement.batchId ?? undefined }, hash: "statement-receipt" }}>
                Back to statement receipt
              </Link>
            )}
          </CardHeader>
          <CardContent>
            {pages > 1 && (
              <nav aria-label="Transaction pages" className="mb-4 flex flex-wrap items-center gap-4 text-sm">
                <span>Page {page} of {pages} · Select all applies to this page</span>
                {[page - 1, page + 1].filter((target) => target > 0 && target <= pages).map((target) => (
                  <Link key={target} className="text-primary underline"
                    href={{ pathname: "/transactions", query: { ...filters, month: ledgerMonth, page: target }, hash: "transaction-ledger" }}>
                    {target < page ? "Previous" : "Next"}
                  </Link>
                ))}
              </nav>
            )}
            <TransactionBulkTable
              categories={categories}
              month={ledgerMonth}
              filters={filters}
              key={ledgerQuery + transactions.map(({ id }) => id).join(",")}
              transactions={transactions.map((transaction) => ({
                id: transaction.id,
                date: transaction.date,
                amount: Number(transaction.amount),
                type: transaction.type,
                direction: transaction.direction,
                description: transaction.displayName ?? transaction.rawDescription,
                accountName: transaction.account.name,
                categoryName: categoryLabel(transaction.category) ?? null,
                confidence: transaction.confidence,
                isShared: transaction.isShared,
                excludeFromSpending: transaction.excludeFromSpending
              }))}
            />
          </CardContent>
        </Card>

        <EntryForms month={month} accounts={accounts} categories={categories} transactionTypes={transactionTypes} />
      </div>
    </AppShell>
  );
}

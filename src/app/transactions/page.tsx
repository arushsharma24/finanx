import Link from "next/link";

import { createSharedAdjustmentAction, createTransactionAction, updateTransactionAction } from "@/app/actions";
import { MetricTransactions } from "@/components/finance/metric-transactions";
import { headlineMetrics } from "@/lib/finance/contributions";
import { resolveImportMonth } from "@/lib/finance/import-coverage";
import { OneOffButton } from "@/components/finance/one-off-button";
import { TransactionBulkTable } from "@/components/finance/transaction-bulk-table";
import { ledgerGroups, TransactionTotals } from "@/components/finance/transaction-totals";
import { AppShell } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { getLedgerMerchants } from "@/lib/finance/queries";
import { prisma } from "@/lib/prisma";
import { formatCurrency, toTitleCase } from "@/lib/utils";
import { createMonthPeriod, getMonthOptions, getReferenceData, getTransactionList } from "@/lib/finance";

const transactionTypes = ["expense", "income", "investment", "transfer", "reimbursement", "split_settlement", "refund", "adjustment", "unknown"];

export default async function TransactionsPage({ searchParams }: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params: Record<string, string | undefined> = Object.fromEntries(
    Object.entries((await searchParams) ?? {}).filter((entry): entry is [string, string] => typeof entry[1] === "string")
  );
  const metric = headlineMetrics.find((value) => value === params.metric);
  if (metric) return <MetricTransactions metric={metric} params={params} />;
  const statementId = params.statement || undefined;
  const [monthOptions, statement] = await Promise.all([
    getMonthOptions(),
    statementId ? prisma.statementImport.findUnique({ where: { id: statementId }, select: { id: true, filename: true, batchId: true } }) : null
  ]);
  const month = typeof params.month === "string" && /^[1-9]\d{3}-(?:0[1-9]|1[0-2])$/.test(params.month)
    ? params.month : monthOptions[0].value;
  const ledgerMonth = params.month === "all" ? "all" : month;
  if (!monthOptions.some((option) => option.value === month)) monthOptions.unshift({ value: month, label: createMonthPeriod(month).label });
  const [{ accounts, categories }, { transactions }, merchants] = await Promise.all([
    getReferenceData(),
    getTransactionList({
      month,
      allDates: ledgerMonth === "all",
      start: params.start,
      end: params.end,
      minAmount: params.minAmount,
      maxAmount: params.maxAmount,
      direction: params.direction,
      sourceFileId: statementId,
      accountId: params.accountId,
      categoryId: params.categoryId,
      merchant: params.merchant,
      type: params.type,
      uncategorizedOnly: params.uncategorized === "1",
      sharedOnly: params.shared === "1",
      search: params.search
    }),
    getLedgerMerchants()
  ]);
  const filters = Object.fromEntries(
    Object.entries(params).filter((entry): entry is [string, string] => entry[0] !== "edit" && entry[0] !== "from" && typeof entry[1] === "string")
  );
  const ledgerQuery = new URLSearchParams({ ...filters, month: ledgerMonth }).toString();
  const editTransaction = transactions.find((transaction) => transaction.id === params.edit) ?? null;
  const fromQueue = params.from === "queue";
  const reviewMonth = resolveImportMonth(month).selected;
  const expenses = editTransaction ? await prisma.transaction.findMany({
    where: { type: "expense", id: { not: editTransaction.id } },
    select: { id: true, date: true, displayName: true, rawDescription: true, amount: true, account: { select: { name: true } } },
    orderBy: [{ date: "desc" }, { id: "asc" }]
  }) : [];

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
              <Select aria-label="Filter by category" defaultValue={params.categoryId ?? ""} name="categoryId">
                <option value="">All categories</option>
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
                <input defaultChecked={params.uncategorized === "1"} name="uncategorized" type="checkbox" value="1" />
                Uncategorized
              </label>
              <label className="flex items-center gap-2 py-2 text-sm font-medium">
                <input defaultChecked={params.shared === "1"} name="shared" type="checkbox" value="1" />
                Shared only
              </label>
              <div className="flex items-center gap-4 sm:col-span-full">
                <Button type="submit">Apply filters</Button>
                <Link className="text-sm font-medium text-primary underline" href={{ pathname: "/transactions", query: { month, statement: statementId } }}>Reset filters</Link>
              </div>
            </form>
          </CardContent>
        </Card>

        <TransactionTotals transactions={transactions} group={params.group ?? ""} />

        {editTransaction ? (
          <Card id="edit-transaction" className="scroll-mt-4">
            <CardHeader>
              <CardTitle>Edit transaction</CardTitle>
              <Link className="self-start text-sm font-medium text-primary underline" href={{ pathname: "/review", query: { month: reviewMonth, transaction: editTransaction.id } }}>Preview a type change</Link>
              {editTransaction.type === "investment" && editTransaction.direction === "outflow" &&
                <Link className="self-start text-sm font-medium text-primary underline" href={`/transactions/investments/${editTransaction.id}`}>Fund details</Link>}
              {(editTransaction.isOneOff || (editTransaction.type === "expense" && editTransaction.direction === "outflow" && !editTransaction.excludeFromSpending)) &&
                <OneOffButton id={editTransaction.id} marked={editTransaction.isOneOff} />}
              <CardDescription>For a received split repayment, choose Split settlement. Link the original expense to apply its card or other source and category.</CardDescription>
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
                <label className="space-y-2 md:col-span-2">
                  <span className="text-sm font-medium">Original expense for a split settlement</span>
                  <Select name="settledExpenseId" defaultValue={editTransaction.settledExpenseId ?? ""}>
                    <option value="">No linked expense</option>
                    {expenses.map((expense) => (
                      <option key={expense.id} value={expense.id}>
                        {expense.date.toISOString().slice(0, 10)} · {expense.account.name} · {expense.displayName ?? expense.rawDescription} · {formatCurrency(Number(expense.amount))}
                      </option>
                    ))}
                  </Select>
                </label>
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
            <TransactionBulkTable
              categories={categories.map((category) => ({ id: category.id, name: category.name }))}
              month={ledgerMonth}
              filters={filters}
              key={ledgerQuery}
              transactions={transactions.map((transaction) => ({
                id: transaction.id,
                date: transaction.date,
                amount: Number(transaction.amount),
                type: transaction.type,
                direction: transaction.direction,
                description: transaction.displayName ?? transaction.rawDescription,
                accountName: transaction.account.name,
                categoryName: transaction.category?.name ?? null,
                confidence: transaction.confidence,
                isShared: transaction.isShared,
                excludeFromSpending: transaction.excludeFromSpending
              }))}
            />
          </CardContent>
        </Card>

        <div className="grid items-start gap-6 xl:grid-cols-[1.35fr_1fr]">
          <Card>
            <CardHeader>
              <CardTitle>Manual transaction entry</CardTitle>
            </CardHeader>
            <CardContent>
              <form action={createTransactionAction} className="grid gap-3 md:grid-cols-2">
                <input name="month" type="hidden" value={month} />
                <label className="block min-w-0 space-y-1 text-sm font-medium">
                  <span>Date</span>
                  <Input defaultValue={month ? `${month}-01` : ""} name="date" required type="date" />
                </label>
                <label className="block min-w-0 space-y-1 text-sm font-medium">
                  <span>Account</span>
                  <Select name="accountId" required defaultValue="">
                    <option value="" disabled>Select account</option>
                    {accounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.name}
                      </option>
                    ))}
                  </Select>
                </label>
                <label className="block min-w-0 space-y-1 text-sm font-medium">
                  <span>Amount</span>
                  <Input min="0" name="amount" step="0.01" required type="number" />
                </label>
                <label className="block min-w-0 space-y-1 text-sm font-medium">
                  <span>Direction</span>
                  <Select name="direction">
                    <option value="outflow">Outflow</option>
                    <option value="inflow">Inflow</option>
                  </Select>
                </label>
                <div className="md:col-span-2">
                  <label className="block min-w-0 space-y-1 text-sm font-medium">
                    <span>Merchant or description</span>
                    <Input name="rawDescription" required />
                  </label>
                </div>
                <label className="block min-w-0 space-y-1 text-sm font-medium">
                  <span>Type</span>
                  <Select name="type">
                    {transactionTypes.map((type) => (
                      <option key={type} value={type}>
                        {toTitleCase(type)}
                      </option>
                    ))}
                  </Select>
                </label>
                <label className="block min-w-0 space-y-1 text-sm font-medium">
                  <span>Category</span>
                  <Select defaultValue="" name="categoryId">
                    <option value="">No category yet</option>
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </Select>
                </label>
                <details className="border-t py-3 md:col-span-2">
                  <summary className="cursor-pointer text-sm font-semibold text-primary">Shared expense, spending exclusions, and notes</summary>
                  <div className="mt-3 grid gap-3 md:grid-cols-2">
                    <label className="flex items-center gap-2 py-2 text-sm font-medium">
                      <input name="isShared" type="checkbox" />
                      Shared expense
                    </label>
                    <label className="block min-w-0 space-y-1 text-sm font-medium">
                      <span>Personal share</span>
                      <Input min="0" name="personalShareAmount" step="0.01" type="number" />
                    </label>
                    <label className="flex items-center gap-2 py-2 text-sm font-medium">
                      <input name="excludeFromSpending" type="checkbox" />
                      Exclude from spending
                    </label>
                    <label className="block min-w-0 space-y-1 text-sm font-medium">
                      <span>Exclusion reason</span>
                      <Input name="excludeReason" />
                    </label>
                    <div className="md:col-span-2">
                      <label className="block min-w-0 space-y-1 text-sm font-medium">
                        <span>Notes</span>
                        <Textarea name="notes" />
                      </label>
                    </div>
                  </div>
                </details>
                <Button className="justify-self-start md:col-span-2" type="submit">
                  Save transaction
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Shared adjustment</CardTitle>
            </CardHeader>
            <CardContent>
              <form action={createSharedAdjustmentAction} className="grid gap-3">
                <input name="month" type="hidden" value={month} />
                <label className="block min-w-0 space-y-1 text-sm font-medium">
                  <span>Adjustment description</span>
                  <Input name="description" placeholder="Adjustment note" />
                </label>
                <label className="block min-w-0 space-y-1 text-sm font-medium">
                  <span>Category</span>
                  <Select defaultValue="" name="categoryId">
                    <option value="">Select category</option>
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </Select>
                </label>
                <label className="block min-w-0 space-y-1 text-sm font-medium">
                  <span>Amount</span>
                  <Input min="0" name="amount" step="0.01" required type="number" />
                </label>
                <label className="block min-w-0 space-y-1 text-sm font-medium">
                  <span>Adjustment type</span>
                  <Select name="adjustmentType">
                    <option value="reduce_expense">Repayment received, reduce expense</option>
                    <option value="increase_expense">Repayment sent, increase expense</option>
                  </Select>
                </label>
                <label className="block min-w-0 space-y-1 text-sm font-medium">
                  <span>Notes</span>
                  <Textarea name="notes" />
                </label>
                <Button className="justify-self-start" type="submit">Save shared adjustment</Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}

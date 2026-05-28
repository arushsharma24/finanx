import { createSharedAdjustmentAction, createTransactionAction, updateTransactionAction } from "@/app/actions";
import { TransactionBulkTable } from "@/components/finance/transaction-bulk-table";
import { AppShell } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { createMonthPeriod, getMonthOptions, getReferenceData, getTransactionList } from "@/lib/finance";

const transactionTypes = ["expense", "income", "investment", "transfer", "reimbursement", "refund", "adjustment", "unknown"];

export default async function TransactionsPage({
  searchParams
}: {
  searchParams?: Promise<{
    month?: string;
    accountId?: string;
    categoryId?: string;
    type?: string;
    uncategorized?: string;
    shared?: string;
    search?: string;
    edit?: string;
  }>;
}) {
  const params = (await searchParams) ?? {};
  const month = params.month ?? "2026-04";
  const [{ accounts, categories }, { transactions }, monthOptions] = await Promise.all([
    getReferenceData(),
    getTransactionList({
      month,
      accountId: params.accountId,
      categoryId: params.categoryId,
      type: params.type,
      uncategorizedOnly: params.uncategorized === "1",
      sharedOnly: params.shared === "1",
      search: params.search
    }),
    getMonthOptions()
  ]);
  const editTransaction = transactions.find((transaction) => transaction.id === params.edit) ?? null;
  const period = createMonthPeriod(month);

  return (
    <AppShell pathname="/transactions">
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Filters</CardTitle>
            <CardDescription>Review cashflow, spending, and corrections for {period.label}.</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="grid gap-3 md:grid-cols-4 xl:grid-cols-7" method="get">
              <Select defaultValue={month} name="month">
                {monthOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
              <Select defaultValue={params.accountId ?? ""} name="accountId">
                <option value="">All accounts</option>
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </Select>
              <Select defaultValue={params.categoryId ?? ""} name="categoryId">
                <option value="">All categories</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </Select>
              <Select defaultValue={params.type ?? ""} name="type">
                <option value="">All types</option>
                {transactionTypes.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </Select>
              <Input defaultValue={params.search ?? ""} name="search" placeholder="Search description" />
              <label className="flex items-center gap-2 rounded-2xl border bg-background px-4 py-2 text-sm">
                <input defaultChecked={params.uncategorized === "1"} name="uncategorized" type="checkbox" value="1" />
                Uncategorized
              </label>
              <label className="flex items-center gap-2 rounded-2xl border bg-background px-4 py-2 text-sm">
                <input defaultChecked={params.shared === "1"} name="shared" type="checkbox" value="1" />
                Shared only
              </label>
              <Button className="md:col-span-4 xl:col-span-7" type="submit">
                Apply filters
              </Button>
            </form>
          </CardContent>
        </Card>

        <div className="grid gap-6 xl:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Manual transaction entry</CardTitle>
              <CardDescription>Capture clean data before imports or patch anything the imports missed.</CardDescription>
            </CardHeader>
            <CardContent>
              <form action={createTransactionAction} className="grid gap-3 md:grid-cols-2">
                <input name="month" type="hidden" value={month} />
                <Input defaultValue={month ? `${month}-01` : ""} name="date" type="date" />
                <Select name="accountId">
                  {accounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.name}
                    </option>
                  ))}
                </Select>
                <Input min="0" name="amount" placeholder="Amount" step="0.01" type="number" />
                <Select name="direction">
                  <option value="outflow">Outflow</option>
                  <option value="inflow">Inflow</option>
                </Select>
                <div className="md:col-span-2">
                  <Input name="rawDescription" placeholder="Merchant or description" />
                </div>
                <Select name="type">
                  {transactionTypes.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </Select>
                <Select defaultValue="" name="categoryId">
                  <option value="">No category yet</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </Select>
                <label className="flex items-center gap-2 rounded-2xl border bg-background px-4 py-2 text-sm">
                  <input name="isShared" type="checkbox" />
                  Shared expense
                </label>
                <Input min="0" name="personalShareAmount" placeholder="Personal share" step="0.01" type="number" />
                <label className="flex items-center gap-2 rounded-2xl border bg-background px-4 py-2 text-sm">
                  <input name="excludeFromSpending" type="checkbox" />
                  Exclude from spending
                </label>
                <Input name="excludeReason" placeholder="Exclude reason" />
                <div className="md:col-span-2">
                  <Textarea name="notes" placeholder="Notes" />
                </div>
                <Button className="md:col-span-2" type="submit">
                  Save transaction
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Shared adjustment</CardTitle>
              <CardDescription>Model monthly Splitwise-style adjustments without double counting personal spend.</CardDescription>
            </CardHeader>
            <CardContent>
              <form action={createSharedAdjustmentAction} className="grid gap-3">
                <input name="month" type="hidden" value={month} />
                <Input name="description" placeholder="Adjustment note" />
                <Select defaultValue="" name="categoryId">
                  <option value="">Select category</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </Select>
                <Input min="0" name="amount" placeholder="Amount" step="0.01" type="number" />
                <Select name="adjustmentType">
                  <option value="reduce_expense">Someone owes me, reduce expense</option>
                  <option value="increase_expense">I owe someone, increase expense</option>
                </Select>
                <Textarea name="notes" placeholder="Notes" />
                <Button type="submit">Save shared adjustment</Button>
              </form>
            </CardContent>
          </Card>
        </div>

        {editTransaction ? (
          <Card>
            <CardHeader>
              <CardTitle>Edit transaction</CardTitle>
              <CardDescription>Keep the accounting layer correct when a transaction needs a manual fix.</CardDescription>
            </CardHeader>
            <CardContent>
              <form action={updateTransactionAction} className="grid gap-3 md:grid-cols-2">
                <input name="id" type="hidden" value={editTransaction.id} />
                <input name="month" type="hidden" value={month} />
                <Input defaultValue={new Date(editTransaction.date).toISOString().slice(0, 10)} name="date" type="date" />
                <Select defaultValue={editTransaction.accountId} name="accountId">
                  {accounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.name}
                    </option>
                  ))}
                </Select>
                <Input defaultValue={Number(editTransaction.amount)} name="amount" step="0.01" type="number" />
                <Select defaultValue={editTransaction.direction} name="direction">
                  <option value="outflow">Outflow</option>
                  <option value="inflow">Inflow</option>
                </Select>
                <div className="md:col-span-2">
                  <Input defaultValue={editTransaction.rawDescription} name="rawDescription" />
                </div>
                <Select defaultValue={editTransaction.type} name="type">
                  {transactionTypes.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </Select>
                <Select defaultValue={editTransaction.categoryId ?? ""} name="categoryId">
                  <option value="">No category yet</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </Select>
                <label className="flex items-center gap-2 rounded-2xl border bg-background px-4 py-2 text-sm">
                  <input defaultChecked={editTransaction.isShared} name="isShared" type="checkbox" />
                  Shared expense
                </label>
                <Input defaultValue={Number(editTransaction.personalShareAmount ?? 0) || ""} name="personalShareAmount" step="0.01" type="number" />
                <label className="flex items-center gap-2 rounded-2xl border bg-background px-4 py-2 text-sm">
                  <input defaultChecked={editTransaction.excludeFromSpending} name="excludeFromSpending" type="checkbox" />
                  Exclude from spending
                </label>
                <Input defaultValue={editTransaction.excludeReason ?? ""} name="excludeReason" />
                <div className="md:col-span-2">
                  <Textarea defaultValue={editTransaction.notes ?? ""} name="notes" />
                </div>
                <Button className="md:col-span-2" type="submit">
                  Update transaction
                </Button>
              </form>
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle>Transaction ledger</CardTitle>
            <CardDescription>Filter, bulk-edit, and inspect the money flow without losing type accuracy.</CardDescription>
          </CardHeader>
          <CardContent>
            <TransactionBulkTable
              categories={categories.map((category) => ({ id: category.id, name: category.name }))}
              month={month}
              transactions={transactions.map((transaction) => ({
                id: transaction.id,
                date: transaction.date,
                amount: Number(transaction.amount),
                type: transaction.type,
                direction: transaction.direction,
                rawDescription: transaction.rawDescription,
                accountName: transaction.account.name,
                categoryName: transaction.category?.name ?? null,
                confidence: transaction.confidence,
                isShared: transaction.isShared,
                excludeFromSpending: transaction.excludeFromSpending
              }))}
            />
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}

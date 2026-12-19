import { createSharedAdjustmentAction, createTransactionAction } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toTitleCase } from "@/lib/utils";

type Option = { id: string; name: string };

export function EntryForms({ month, accounts, categories, transactionTypes }: {
  month: string;
  accounts: Option[];
  categories: Option[];
  transactionTypes: string[];
}) {
  return (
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
  );
}

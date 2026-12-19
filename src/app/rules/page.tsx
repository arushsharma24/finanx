import { categoryLabel } from "@/lib/finance/category-paths";
import { deleteScopedTypeRule } from "@/app/review/actions";
import { prisma } from "@/lib/prisma";
import { toTitleCase } from "@/lib/utils";
import { createRuleAction, deleteRuleAction, resumeExpenseRuleAction } from "@/app/actions";
import { AppShell } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { getReferenceData } from "@/lib/finance/queries";

export default async function RulesPage() {
  const [{ accounts, categories, rules }, scoped] = await Promise.all([getReferenceData(), prisma.scopedTypeRule.findMany({ orderBy: { createdAt: "desc" } })]);

  return (
    <AppShell pathname="/rules">
      <div className="space-y-6">
        {scoped.length > 0 && <Card>
          <CardHeader><CardTitle>Remembered type decisions</CardTitle></CardHeader>
          <CardContent className="divide-y">
            {scoped.map((rule) => <form action={deleteScopedTypeRule} key={rule.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
              <input type="hidden" name="rule" value={rule.id} />
              <span>{rule.payee} · {accounts.find(({ id }) => id === rule.accountId)?.name ?? "Inactive account"} · {rule.direction} → {toTitleCase(rule.type)}</span>
              <Button type="submit" variant="outline">Stop applying</Button>
            </form>)}
          </CardContent>
        </Card>}
        <Card>
          <CardHeader>
            <CardTitle>Create rule</CardTitle>
            <CardDescription>Rules run before manual review and keep import + categorization fast over time.</CardDescription>
          </CardHeader>
          <CardContent>
            <form action={createRuleAction} className="grid gap-3 md:grid-cols-3">
              <Input name="name" placeholder="Rule name" />
              <Input name="matchText" placeholder="Match text" />
              <Select name="matchType">
                <option value="contains">Contains</option>
                <option value="exact">Exact</option>
                <option value="regex">Regex</option>
              </Select>
              <Select defaultValue="" name="accountId">
                <option value="">Any account</option>
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </Select>
              <Select name="categoryId">
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </Select>
              <Select defaultValue="expense" name="transactionType">
                {["expense", "income", "investment", "transfer", "reimbursement", "refund", "adjustment", "unknown"].map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </Select>
              <Input defaultValue="100" name="priority" placeholder="Priority" type="number" />
              <Button className="md:col-span-3" type="submit">
                Save rule
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Rule library</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="min-w-full divide-y divide-border text-sm">
              <thead className="bg-secondary/50">
                <tr>
                  <th className="px-4 py-3 text-left">Match</th>
                  <th className="px-4 py-3 text-left">Category</th>
                  <th className="px-4 py-3 text-left">Account</th>
                  <th className="px-4 py-3 text-left">Priority</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-card/70">
                {rules.map((rule) => (
                  <tr key={rule.id}>
                    <td className="px-4 py-3">{rule.matchText}</td>
                    <td className="px-4 py-3">
                      {categoryLabel(rule.category)}{!rule.active && <span className="ml-2 text-muted-foreground">Paused</span>}
                      {!rule.active && !rule.category.active && rule.transactionType === "expense" && (
                        <form action={resumeExpenseRuleAction} className="mt-2 flex min-w-64 items-center gap-2">
                          <input type="hidden" name="id" value={rule.id} />
                          <Select name="categoryId" defaultValue="" required aria-label={`New category for ${rule.matchText}`}>
                            <option value="" disabled>Choose replacement</option>
                            {categories.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                          </Select>
                          <Button type="submit" variant="outline">Resume</Button>
                        </form>
                      )}
                    </td>
                    <td className="px-4 py-3">{rule.account?.name ?? "Any"}</td>
                    <td className="px-4 py-3">{rule.priority}</td>
                    <td className="px-4 py-3 text-right">
                      <form action={deleteRuleAction}>
                        <input name="id" type="hidden" value={rule.id} />
                        <Button type="submit" variant="outline">
                          Delete
                        </Button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}

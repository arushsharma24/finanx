import { createAccountAction } from "@/app/actions";
import { AppShell } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { getReferenceData } from "@/lib/finance/queries";

export default async function AccountsPage() {
  const { accounts } = await getReferenceData();

  return (
    <AppShell pathname="/accounts">
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Create account</CardTitle>
            <CardDescription>Cards, bank accounts, cash, investments, and Splitwise all enter the system as explicit sources.</CardDescription>
          </CardHeader>
          <CardContent>
            <form action={createAccountAction} className="grid gap-3 md:grid-cols-2">
              <Input name="name" placeholder="Account name" />
              <Select name="type">
                {["bank_account", "credit_card", "cash", "investment", "splitwise", "wallet", "other"].map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </Select>
              <Input name="institution" placeholder="Institution" />
              <Input name="last4" placeholder="Last 4 digits" />
              <div className="md:col-span-2">
                <Textarea name="notes" placeholder="Notes" />
              </div>
              <Button className="md:col-span-2" type="submit">
                Save account
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Active accounts</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {accounts.map((account) => (
              <div className="rounded-3xl border bg-white/80 p-4" key={account.id}>
                <p className="font-medium">{account.name}</p>
                <p className="mt-1 text-sm capitalize text-muted-foreground">{account.type.replace("_", " ")}</p>
                <p className="mt-3 text-sm text-muted-foreground">
                  {account.institution ?? "No institution"} {account.last4 ? `· ${account.last4}` : ""}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}

import type { Route } from "next";
import { cookies } from "next/headers";
import Link from "next/link";

import { setTheme } from "@/app/settings/actions";
import { AppShell } from "@/components/layout/app-shell";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const tour = [
  {
    title: "Set up your accounts",
    text: "Create an account for each bank account and credit card. Choose the source type so expenses appear under the correct spending total.",
    links: [{ href: "/accounts", label: "Open Accounts" }]
  },
  {
    title: "Import one completed month",
    text: "Pick a past month and upload each bank or card statement under its matching account. Check the mapped dates and amounts, build a preview, then confirm. A card billing cycle can include transactions from two calendar months.",
    links: [{ href: "/import", label: "Open Import" }]
  },
  {
    title: "Check statement coverage",
    text: "In Import, select the same completed month. Compare the listed files with your statements and mark each account reviewed once the whole month is covered. Confirm no activity for any account with zero transactions that month.",
    links: [{ href: "/import", label: "Open import coverage" }]
  },
  {
    title: "Correct transactions and settled splits",
    text: "Filter by month and account, then edit any ambiguous entries. Use Transfer for card bill payments and transfers between your own accounts. Mark a received repayment as Split settlement and link the original expense to apply its source and category.",
    links: [{ href: "/transactions", label: "Open Transactions" }]
  },
  {
    title: "Categorize spending",
    text: "Assign expense categories in the review queue or in Transactions. Create spending categories and optional monthly budgets, then add merchant rules for future imports.",
    links: [{ href: "/categorize", label: "Open Categorize" }, { href: "/categories", label: "Open Categories" }, { href: "/rules", label: "Open Rules" }]
  },
  {
    title: "Read your monthly report",
    text: "Select the same month on the Dashboard to see income, investments, card spend, and other spending. Open Monthly Report for the category breakdown and budget comparison.",
    links: [{ href: "/dashboard", label: "Open Dashboard" }, { href: "/reports/monthly", label: "Open Monthly Report" }]
  }
] satisfies Array<{ title: string; text: string; links: Array<{ href: Route; label: string }> }>;

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  const [params, preferences] = await Promise.all([searchParams, cookies()]);
  const step = Number(params.step);
  const current = Number.isInteger(step) ? tour[step - 1] : undefined;
  const dark = preferences.get("finanx-theme")?.value === "dark";
  const tourLink = (page: number) => ({ pathname: "/settings" as const, query: { step: page }, hash: "tour" });

  return (
    <AppShell pathname="/settings">
      <div className="space-y-6">
        <h1 className="text-3xl font-extrabold tracking-tight">Settings</h1>
        <Card>
          <CardHeader>
            <CardTitle>Appearance</CardTitle>
            <CardDescription>Choose a theme for this browser.</CardDescription>
          </CardHeader>
          <CardContent>
            <form action={setTheme} className="flex gap-2">
              <Button aria-pressed={!dark} name="theme" type="submit" value="light" variant={dark ? "outline" : "default"}>Light</Button>
              <Button aria-pressed={dark} name="theme" type="submit" value="dark" variant={dark ? "default" : "outline"}>Dark</Button>
            </form>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>AI playground</CardTitle>
            <CardDescription>Try prompts and compare local Ollama models on sample statements and transactions.</CardDescription>
          </CardHeader>
          <CardContent>
            <Link className={buttonVariants({ variant: "outline" })} href="/settings/playground">Open playground</Link>
          </CardContent>
        </Card>
        <Card id="tour">
          <CardHeader>
            <CardTitle>Finanx tour</CardTitle>
            <CardDescription>Follow a month from statement import to the spending report.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {current ? (
              <>
                <p className="text-sm text-muted-foreground">Step {step} of {tour.length}</p>
                <h2 className="text-lg font-bold">{current.title}</h2>
                <p className="max-w-3xl text-sm text-muted-foreground">{current.text}</p>
                <div className="flex flex-wrap gap-2">
                  {current.links.map((link) => (
                    <Link className={buttonVariants({ variant: "outline" })} href={link.href} key={link.href}>{link.label}</Link>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2 border-t pt-4">
                  {step > 1 ? <Link className={buttonVariants({ variant: "ghost" })} href={tourLink(step - 1)}>Back</Link> : null}
                  {step < tour.length ? <Link className={buttonVariants()} href={tourLink(step + 1)}>Next step</Link> : null}
                  <Link className={buttonVariants({ variant: step === tour.length ? "default" : "ghost" })} href="/settings">
                    {step === tour.length ? "Finish tour" : "Exit tour"}
                  </Link>
                </div>
              </>
            ) : <Link className={buttonVariants()} href={tourLink(1)}>Start tour</Link>}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}

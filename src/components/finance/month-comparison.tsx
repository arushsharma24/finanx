import Link from "next/link";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { HeadlineMetric } from "@/lib/finance/contributions";
import type { DashboardMonth } from "@/lib/finance/dashboard";
import { compareMonths, type ComparisonBasis, type ContributionGroup } from "@/lib/finance/month-comparison";
import { createMonthPeriod } from "@/lib/finance/period";
import { formatCurrency, formatSignedCurrency, toTitleCase } from "@/lib/utils";

function CoverageNotes({ comparison, current, prior, basis }: {
  comparison: ReturnType<typeof compareMonths>; current: string; prior: string; basis: ComparisonBasis;
}) {
  return (
    <div className="space-y-1 text-sm text-muted-foreground">
      {comparison.missingCurrent.length > 0 && <p>{current} has no statement evidence for {comparison.missingCurrent.join(", ")}.</p>}
      {comparison.missingPrior.length > 0 && <p>{prior} has no statement evidence for {comparison.missingPrior.join(", ")}.</p>}
      {comparison.coverageDiffers && <p>Statement coverage differs between months.</p>}
      {basis === "same" && (comparison.omitted.length > 0 || comparison.unassigned) && (
        <p>Excluded from this comparison · {[...comparison.omitted, ...(comparison.unassigned ? ["adjustments without an account"] : [])].join(", ")}.</p>
      )}
    </div>
  );
}

export function MonthlyChanges({ current, prior, basis, controls }: {
  current: DashboardMonth; prior: DashboardMonth; basis: ComparisonBasis;
  controls: React.ReactNode;
}) {
  return (
    <Card id="comparison" className="scroll-mt-3">
      <CardHeader className="p-4 sm:p-6">
        <CardTitle>What changed</CardTitle>
        <CardDescription>{createMonthPeriod(prior.month).label} → {createMonthPeriod(current.month).label} · {basis === "same" ? "Same sources" : "Recorded totals"}</CardDescription>
        <div className="mt-2">{controls}</div>
      </CardHeader>
      <CardContent className="space-y-4 px-4 pb-4 sm:px-6 sm:pb-6">
        {(["earned", "spent", "invested"] as const).map((metric) => {
          const comparison = compareMonths(current, prior, metric, basis);
          const salary = comparison.groups.find((row) => row.label === "Salary" && row.current !== 0 && row.change === 0);
          const driver = comparison.groups.find((row) => row.change !== 0);
          return (
            <div key={metric} className="space-y-1 border-b pb-3 last:border-b-0 last:pb-0">
              <Link className="font-medium text-primary underline underline-offset-4" href={{ pathname: "/transactions", query: { month: current.month, metric, compare: basis } }}>
                {toTitleCase(metric)}{comparison.available ? ` · ${formatSignedCurrency(comparison.change / 100)}` : ""}
              </Link>
              <CoverageNotes comparison={comparison} current={createMonthPeriod(current.month).label} prior={createMonthPeriod(prior.month).label} basis={basis} />
              {comparison.available ? <p className="text-sm">
                {salary && `Salary unchanged at ${formatCurrency(salary.current / 100)}. `}
                {driver ? `Largest change · ${driver.label} ${formatSignedCurrency(driver.change / 100)}.` : !salary && "Recorded total unchanged."}
              </p> : <p className="text-sm text-muted-foreground">A comparison needs evidence for both months.</p>}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

export function ComparisonDrivers({ current, prior, metric, basis, group }: {
  current: DashboardMonth; prior: DashboardMonth; metric: HeadlineMetric; basis: ComparisonBasis; group: ContributionGroup;
}) {
  const comparison = compareMonths(current, prior, metric, basis, group);
  const currentLabel = createMonthPeriod(current.month).label;
  const priorLabel = createMonthPeriod(prior.month).label;
  const main = comparison.groups.slice(0, 8);
  const rest = comparison.groups.slice(8);

  function values(row: { current: number; prior: number; change: number }) {
    return <>
      <td className="px-3 text-right">{formatCurrency(row.prior / 100)}</td>
      <td className="px-3 text-right">{formatCurrency(row.current / 100)}</td>
      <td className="px-3 text-right">{formatSignedCurrency(row.change / 100)}</td>
    </>;
  }
  const remainder = rest.reduce((total, row) => ({
    prior: total.prior + row.prior, current: total.current + row.current, change: total.change + row.change
  }), { current: 0, prior: 0, change: 0 });

  return (
    <Card>
      <CardHeader>
        <CardTitle>What changed in {toTitleCase(metric)}</CardTitle>
        <CardDescription>{basis === "same" ? "Same sources with statement evidence in both months" : "All recorded contributions"}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 overflow-x-auto">
        <CoverageNotes comparison={comparison} current={currentLabel} prior={priorLabel} basis={basis} />
        {comparison.available ? <>
          <table className="w-full whitespace-nowrap text-sm tabular-nums">
            <thead><tr className="border-b">
              <th scope="col" className="py-2 text-left">Driver</th><th scope="col" className="px-3 text-right">{priorLabel}</th>
              <th scope="col" className="px-3 text-right">{currentLabel}</th><th scope="col" className="px-3 text-right">Change</th>
            </tr></thead>
            <tbody className="divide-y">
              {main.map((row) => <tr key={row.label}><th scope="row" className="py-2 text-left font-medium">{row.label}</th>{values(row)}</tr>)}
              {rest.length > 0 && <tr><th scope="row" className="py-2 text-left font-medium">Remaining drivers</th>{values(remainder)}</tr>}
            </tbody>
            <tfoot><tr className="border-t font-semibold"><th scope="row" className="py-2 text-left">Total</th>
              {values({ current: comparison.currentTotal, prior: comparison.priorTotal, change: comparison.change })}
            </tr></tfoot>
          </table>
          {rest.length > 0 && <details className="text-sm">
            <summary className="cursor-pointer">Show remaining drivers</summary>
            <table className="mt-2 w-full whitespace-nowrap text-sm tabular-nums">
              <thead><tr><th scope="col" className="text-left">Driver</th><th scope="col" className="px-3 text-right">{priorLabel}</th>
                <th scope="col" className="px-3 text-right">{currentLabel}</th><th scope="col" className="px-3 text-right">Change</th></tr></thead>
              <tbody>{rest.map((row) => <tr key={row.label}><th scope="row" className="py-2 text-left font-medium">{row.label}</th>{values(row)}</tr>)}</tbody>
            </table>
          </details>}
          <p className="text-sm text-muted-foreground">The transaction list below shows all recorded contributions for {currentLabel}.</p>
        </> : <p className="text-sm text-muted-foreground">A comparison needs evidence for both months.</p>}
      </CardContent>
    </Card>
  );
}

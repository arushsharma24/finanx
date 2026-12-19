import { setInvestmentDestination } from "@/app/transactions/destination-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { sources } from "@/lib/finance/destinations";

export function DestinationField({ value }: { value?: string | null }) {
  return (
    <label className="block space-y-1 text-sm font-medium">
      <span>Investment destination</span>
      <Input name="destination" list="investment-destinations" maxLength={120}
        defaultValue={value ?? ""} placeholder="Choose or type a destination" />
    </label>
  );
}

export function DestinationOptions() {
  return <datalist id="investment-destinations">
    {Object.values(sources).map((label) => <option key={label} value={label} />)}
  </datalist>;
}

export function DestinationEditor({ id, value }: { id: string; value?: string | null }) {
  return (
    <details className="mt-2" key={value}>
      <summary className="cursor-pointer font-medium text-primary underline">
        {value ? "Change destination" : "Assign destination"}
      </summary>
      <form action={setInvestmentDestination} className="mt-2 flex flex-wrap items-end gap-2">
        <input type="hidden" name="id" value={id} />
        <DestinationField value={value} />
        <Button type="submit" size="sm">Save destination</Button>
        <p className="w-full text-xs text-muted-foreground">Leave blank to group by description. This only changes how this investment is grouped.</p>
      </form>
    </details>
  );
}

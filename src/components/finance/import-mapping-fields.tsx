import { Select } from "@/components/ui/select";
import { importMappingFields, type ImportColumnMapping } from "@/lib/finance/import-columns";

export function ImportMappingFields({ headers, mapping, spreadsheet, investment = false }: {
  headers: string[];
  mapping?: ImportColumnMapping;
  spreadsheet: boolean;
  investment?: boolean;
}) {
  return (
    <>
      {investment && (
        <p className="text-sm text-muted-foreground sm:col-span-2">
          Map amounts in INR. Supported activities include SIP, lump sum, buy, sell, redemption, deposit, and withdrawal.
        </p>
      )}
      {importMappingFields.filter((field) => (field === "investmentActivity" ? investment : field !== "direction" || !investment)).map((field) => (
        <label className="space-y-2" key={field}>
          <span className="text-sm font-medium capitalize">{field === "investmentActivity" ? "Investment activity" : field}</span>
          <Select defaultValue={mapping?.[field] ?? ""} name={field}>
            <option value="">Not mapped</option>
            {Array.from(new Set(headers)).map((header) => <option key={header} value={header}>{header}</option>)}
          </Select>
        </label>
      ))}
      {spreadsheet && (
        <>
          <label className="space-y-2">
            <span className="text-sm font-medium">Spreadsheet date order</span>
            <Select name="dateOrder" defaultValue={mapping?.dateOrder ?? "DMY"}>
              <option value="DMY">Day / month / year</option>
              <option value="MDY">Month / day / year</option>
            </Select>
          </label>
          {!investment && <label className="flex items-center gap-2 text-sm">
            <input name="positiveIsCredit" type="checkbox" defaultChecked={mapping?.positiveIsCredit} />
            Positive signed amounts are credits
          </label>}
        </>
      )}
    </>
  );
}

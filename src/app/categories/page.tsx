import { createCategoryAction } from "@/app/actions";
import { AppShell } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { getReferenceData } from "@/lib/finance/queries";
import { formatCurrency } from "@/lib/utils";

export default async function CategoriesPage() {
  const { categories } = await getReferenceData();

  return (
    <AppShell pathname="/categories">
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Create category</CardTitle>
            <CardDescription>Expected monthly amounts power over-budget and unusual-spend analysis on the dashboard.</CardDescription>
          </CardHeader>
          <CardContent>
            <form action={createCategoryAction} className="grid gap-3 md:grid-cols-2">
              <Input name="name" placeholder="Category name" />
              <Select defaultValue="" name="parentCategoryId">
                <option value="">No parent category</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </Select>
              <Input min="0" name="expectedMonthlyAmount" placeholder="Expected monthly amount" step="0.01" type="number" />
              <Input name="color" placeholder="Color hex" />
              <Input name="icon" placeholder="Emoji or icon name" />
              <Button className="md:col-span-2" type="submit">
                Save category
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Budget categories</CardTitle>
          </CardHeader>
          <CardContent className="overflow-hidden">
            <table className="min-w-full divide-y divide-border text-sm">
              <thead className="bg-secondary/50">
                <tr>
                  <th className="px-4 py-3 text-left">Category</th>
                  <th className="px-4 py-3 text-left">Parent</th>
                  <th className="px-4 py-3 text-right">Expected monthly</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-white/70">
                {categories.map((category) => (
                  <tr key={category.id}>
                    <td className="px-4 py-3">{category.name}</td>
                    <td className="px-4 py-3">
                      {categories.find((candidate) => candidate.id === category.parentCategoryId)?.name ?? "Top level"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {category.expectedMonthlyAmount ? formatCurrency(Number(category.expectedMonthlyAmount)) : "—"}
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

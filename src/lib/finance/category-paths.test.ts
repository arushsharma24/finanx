import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";

import { categoryLabel, categoryOptions, categoryPaths } from "./category-paths";
import { spendingPaths } from "./spending-categories";

it("keeps each parent selectable and disambiguates the same child name across groups", () => {
  const categories = [
    { id: "1", name: "Dining", parentCategoryId: null },
    { id: "2", name: "Family", parentCategoryId: "1" },
    { id: "3", name: "Gifts", parentCategoryId: null },
    { id: "4", name: "Family", parentCategoryId: "3" }
  ];
  expect(categoryOptions(categories).map(({ name }) => name)).toEqual(["Dining", "Dining › Family", "Gifts", "Gifts › Family"]);
  expect(categoryLabel({ name: "Family", parentCategory: { name: "Dining" } })).toBe("Dining › Family");
});

it("stops at unavailable or repeated parents", () => {
  const rows = [["a", "A", "b"], ["b", "B", "a"], ["c", "Groceries", "missing"]]
    .map(([id, name, parentCategoryId]) => ({ id, name, parentCategoryId }));
  expect(categoryPaths(rows).map((row) => row.path)).toEqual(["B › A", "A › B", "Groceries"]);
});

it("activates the full catalog without erasing assignments, custom labels or existing budgets", () => {
  const db = new DatabaseSync(":memory:");
  try {
    const migrations = readdirSync("prisma/migrations").filter((name) => /^\d/.test(name)).sort();
    for (const dir of migrations) {
      if (dir.endsWith("spending_categories")) {
        db.exec(`
          INSERT INTO Category(id,name,expectedMonthlyAmount,updatedAt) VALUES
            ('personal','Pet care',1000,0), ('old-bike','Bike / Fuel / Parking',4000,0), ('dates','Eating Out / Dates',6000,0);
          INSERT INTO Account(id,name,type,updatedAt) VALUES ('a','Bank','bank_account',0);
          INSERT INTO "Transaction"(id,accountId,date,amount,direction,rawDescription,normalizedDescription,type,categoryId,updatedAt)
          VALUES ('t','a',0,500,'outflow','Lunch','lunch','expense','finanx_category_dining',0);
        `);
      }
      db.exec(readFileSync("prisma/migrations/" + dir + "/migration.sql", "utf8"));
      if (dir.endsWith("spending_categories")) break;
    }
    const rows = db.prepare("SELECT id,name,parentCategoryId FROM Category WHERE active").all();
    const paths = categoryPaths(rows as unknown as Parameters<typeof categoryPaths>[0]).map(({ path }) => path);
    expect(paths.sort()).toEqual([...spendingPaths, "Pet care"].sort());
    expect(db.prepare("SELECT name,expectedMonthlyAmount FROM Category WHERE id='dates'").get()).toMatchObject({ name: "Dining", expectedMonthlyAmount: 6000 });
    expect(db.prepare("SELECT expectedMonthlyAmount FROM Category WHERE name='Transport'").get()).toMatchObject({ expectedMonthlyAmount: 4000 });
    expect(db.prepare('SELECT categoryId FROM "Transaction" WHERE id=\'t\'').get()).toMatchObject({ categoryId: "finanx_category_dining" });
    expect(db.prepare("SELECT active FROM CategorizationRule WHERE id='finanx_rule_dining'").get()).toMatchObject({ active: 0 });
    expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});

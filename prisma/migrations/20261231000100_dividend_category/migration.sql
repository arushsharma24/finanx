INSERT INTO "Category" ("id", "name", "createdAt", "updatedAt")
SELECT 'category_dividends', 'Dividends', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
WHERE NOT EXISTS (
  SELECT 1 FROM "Category"
  WHERE "name" = 'Dividends' AND "parentCategoryId" IS NULL AND "active" = 1
);

ALTER TABLE "Category" ADD COLUMN "transactionType" TEXT NOT NULL DEFAULT 'expense';

UPDATE "Category"
SET "transactionType" = 'income'
WHERE "parentCategoryId" IS NULL AND lower("name") = 'dividends';

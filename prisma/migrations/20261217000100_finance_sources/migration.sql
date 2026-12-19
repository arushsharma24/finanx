ALTER TABLE "Transaction" ADD COLUMN "settledExpenseId" TEXT REFERENCES "Transaction" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Transaction_settledExpenseId_idx" ON "Transaction"("settledExpenseId");

WITH starter(id, name) AS (
  VALUES ('groceries', 'Groceries'), ('dining', 'Dining & Delivery'), ('transport', 'Transport'),
         ('shopping', 'Shopping'), ('utilities', 'Utilities & Subscriptions'), ('health', 'Health'),
         ('housing', 'Housing / Rent'), ('travel', 'Travel'), ('fees', 'Fees & Charges'),
         ('entertainment', 'Entertainment'), ('education', 'Education'), ('gifts', 'Gifts & Donations')
)
INSERT INTO "Category" ("id", "name", "updatedAt")
SELECT 'finanx_category_' || id, name, CAST(strftime('%s', 'now') AS INTEGER) * 1000
FROM starter
WHERE NOT EXISTS (SELECT 1 FROM "Category" c WHERE lower(c.name) = lower(starter.name));

WITH starter(id, category, pattern) AS (
  VALUES ('groceries', 'Groceries', '\b(?:blinkit|zepto|bigbasket|dmart|grocer(?:y|ies))\b'),
         ('dining', 'Dining & Delivery', '\b(?:zomato|swiggy|restaurant|cafe|dominos|starbucks)\b'),
         ('transport', 'Transport', '\b(?:uber|rapido|ola cabs|fuel|petrol|fastag|metro recharge)\b'),
         ('shopping', 'Shopping', '\b(?:flipkart|myntra|ajio|decathlon|ikea)\b'),
         ('utilities', 'Utilities & Subscriptions', '\b(?:electricity|broadband|jio fiber|airtel|mobile recharge|netflix|spotify)\b'),
         ('health', 'Health', '\b(?:pharmacy|hospital|apollo pharmacy|tata 1mg|pharmeasy)\b'),
         ('housing', 'Housing / Rent', '\b(?:house rent|apartment rent|rent payment)\b'),
         ('travel', 'Travel', '\b(?:irctc|makemytrip|goibibo|cleartrip|indigo airlines|air india)\b'),
         ('fees', 'Fees & Charges', '\b(?:annual fee|late fee|finance charges|bank charges|forex markup)\b'),
         ('entertainment', 'Entertainment', '\b(?:bookmyshow|pvr cinemas|inox cinemas)\b'),
         ('education', 'Education', '\b(?:udemy|coursera|tuition fee|school fee)\b'),
         ('gifts', 'Gifts & Donations', '\b(?:charitable donation|charity)\b')
)
INSERT INTO "CategorizationRule" ("id", "name", "matchText", "matchType", "categoryId", "transactionType", "priority", "updatedAt")
SELECT 'finanx_rule_' || id, 'Starter rule for ' || category, pattern, 'regex',
       (SELECT c.id FROM "Category" c WHERE lower(c.name) = lower(starter.category) ORDER BY c.active DESC, c.parentCategoryId, c.id LIMIT 1),
       'expense', 200, CAST(strftime('%s', 'now') AS INTEGER) * 1000
FROM starter;

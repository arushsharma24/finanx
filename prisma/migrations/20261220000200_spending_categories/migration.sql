-- Keep existing IDs when a label moves. Legacy mixed labels remain available
-- for historical reports but are not destinations for future import rules.
BEGIN IMMEDIATE;

CREATE TEMP TABLE category_plan (name TEXT NOT NULL, parent TEXT, legacy TEXT, parent_id TEXT);
INSERT INTO category_plan (name, parent, legacy) VALUES
  ('Home', NULL, NULL),
  ('Rent', 'Home', 'Housing / Rent'),
  ('Society maintenance', 'Home', NULL),
  ('Household help', 'Home', 'Maid / Services'),
  ('Supplies', 'Home', NULL),
  ('Repairs', 'Home', NULL),
  ('Decor & furniture', 'Home', 'Home / Decor / Furniture'),
  ('Utilities', NULL, NULL),
  ('Electricity', 'Utilities', NULL),
  ('Water & gas', 'Utilities', NULL),
  ('Mobile', 'Utilities', NULL),
  ('Internet', 'Utilities', NULL),
  ('Groceries', NULL, NULL),
  ('Local shops', 'Groceries', NULL),
  ('Supermarkets', 'Groceries', NULL),
  ('Online groceries', 'Groceries', NULL),
  ('Dining', NULL, 'Eating Out / Dates'),
  ('Solo', 'Dining', NULL),
  ('Friends', 'Dining', NULL),
  ('Girlfriend', 'Dining', NULL),
  ('Family', 'Dining', NULL),
  ('Colleagues', 'Dining', NULL),
  ('Food delivery', NULL, 'Food Delivery'),
  ('Solo', 'Food delivery', NULL),
  ('Friends', 'Food delivery', NULL),
  ('Girlfriend', 'Food delivery', NULL),
  ('Family', 'Food delivery', NULL),
  ('Colleagues', 'Food delivery', NULL),
  ('Transport', NULL, 'Bike / Fuel / Parking'),
  ('Fuel', 'Transport', NULL),
  ('Parking & tolls', 'Transport', NULL),
  ('Cabs & autos', 'Transport', NULL),
  ('Public transit', 'Transport', NULL),
  ('Vehicle upkeep', 'Transport', NULL),
  ('Shopping', NULL, NULL),
  ('Clothing', 'Shopping', 'Shopping / Clothes'),
  ('Footwear & accessories', 'Shopping', NULL),
  ('Electronics', 'Shopping', NULL),
  ('Personal gear', 'Shopping', 'Gadgets / Fitness / Personal Gear'),
  ('Personal care', NULL, NULL),
  ('Haircuts & grooming', 'Personal care', NULL),
  ('Skincare & toiletries', 'Personal care', NULL),
  ('Health', NULL, 'Health / Medicine'),
  ('Medicine', 'Health', NULL),
  ('Consultations', 'Health', NULL),
  ('Tests & treatment', 'Health', NULL),
  ('Fitness & sports', 'Health', NULL),
  ('Entertainment', NULL, NULL),
  ('Movies', 'Entertainment', 'Entertainment / Movies'),
  ('Events & outings', 'Entertainment', NULL),
  ('Hobbies & games', 'Entertainment', NULL),
  ('Alcohol & tobacco', 'Entertainment', 'Alcohol / Cigarettes'),
  ('Subscriptions', NULL, NULL),
  ('Streaming', 'Subscriptions', NULL),
  ('Apps & cloud', 'Subscriptions', NULL),
  ('News & reading', 'Subscriptions', NULL),
  ('Memberships', 'Subscriptions', NULL),
  ('Travel', NULL, NULL),
  ('Flights', 'Travel', NULL),
  ('Trains & buses', 'Travel', NULL),
  ('Accommodation', 'Travel', NULL),
  ('Tours & activities', 'Travel', NULL),
  ('Gifts', NULL, NULL),
  ('Family', 'Gifts', 'Gifts / Family'),
  ('Girlfriend', 'Gifts', NULL),
  ('Friends', 'Gifts', NULL),
  ('Colleagues', 'Gifts', NULL),
  ('Giving', NULL, NULL),
  ('Family support', 'Giving', NULL),
  ('Donations', 'Giving', NULL),
  ('Education & work', NULL, 'Education'),
  ('Courses', 'Education & work', NULL),
  ('Books', 'Education & work', NULL),
  ('Work supplies', 'Education & work', NULL),
  ('Coworking', 'Education & work', NULL),
  ('Finance & admin', NULL, NULL),
  ('Bank & card fees', 'Finance & admin', 'Fees & Charges'),
  ('Interest paid', 'Finance & admin', NULL),
  ('Insurance', 'Finance & admin', NULL),
  ('Taxes', 'Finance & admin', NULL),
  ('Official fees', 'Finance & admin', NULL),
  ('Other', NULL, NULL);

-- Do not move custom trees or replace existing destinations.
UPDATE Category AS c SET name = p.name, updatedAt = CURRENT_TIMESTAMP
FROM category_plan AS p
WHERE c.name = p.legacy AND c.parentCategoryId IS NULL AND c.active AND p.parent IS NULL
  AND NOT EXISTS (SELECT 1 FROM Category WHERE parentCategoryId = c.id)
  AND NOT EXISTS (SELECT 1 FROM Category WHERE name = p.name AND parentCategoryId IS NULL AND active);

INSERT INTO Category (id, name, updatedAt)
SELECT 'category_' || lower(hex(randomblob(16))), p.name, CURRENT_TIMESTAMP FROM category_plan p
WHERE p.parent IS NULL AND NOT EXISTS (
  SELECT 1 FROM Category WHERE name = p.name AND parentCategoryId IS NULL AND active
);

UPDATE category_plan SET parent_id = (
  SELECT id FROM Category WHERE name = category_plan.parent AND parentCategoryId IS NULL AND active ORDER BY id LIMIT 1
) WHERE parent IS NOT NULL;

UPDATE Category AS c SET name = p.name, parentCategoryId = p.parent_id, updatedAt = CURRENT_TIMESTAMP
FROM category_plan AS p
WHERE c.name = p.legacy AND c.parentCategoryId IS NULL AND c.active AND p.parent IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM Category WHERE parentCategoryId = c.id)
  AND NOT EXISTS (SELECT 1 FROM Category WHERE name = p.name AND parentCategoryId = p.parent_id);

INSERT INTO Category (id, name, parentCategoryId, updatedAt)
SELECT 'category_' || lower(hex(randomblob(16))), p.name, p.parent_id, CURRENT_TIMESTAMP FROM category_plan p
WHERE p.parent IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM Category WHERE name = p.name AND parentCategoryId = p.parent_id
);

-- Some databases have both the default parent and an older equivalent label.
-- Keep existing transactions and adjustments intact. Move rules and only
-- transfer a budget when the destination has no target of its own.
CREATE TEMP TABLE category_merges AS
SELECT old.id AS source, min(dest.id) AS target
FROM category_plan p JOIN Category old ON old.name = p.legacy
JOIN Category dest ON dest.name = p.name AND dest.parentCategoryId IS p.parent_id
WHERE old.active AND old.parentCategoryId IS NULL AND dest.active AND dest.id <> old.id
  AND NOT EXISTS (SELECT 1 FROM Category WHERE parentCategoryId = old.id)
GROUP BY old.id;

UPDATE Category AS dest SET expectedMonthlyAmount = old.expectedMonthlyAmount, updatedAt = CURRENT_TIMESTAMP
FROM category_merges m JOIN Category old ON m.source = old.id
WHERE dest.id = m.target AND dest.expectedMonthlyAmount IS NULL AND old.expectedMonthlyAmount IS NOT NULL;

UPDATE CategorizationRule SET categoryId = m.target, updatedAt = CURRENT_TIMESTAMP
FROM category_merges m WHERE categoryId = m.source;

UPDATE Category SET active = 0, updatedAt = CURRENT_TIMESTAMP
WHERE active AND parentCategoryId IS NULL AND NOT EXISTS (SELECT 1 FROM Category child WHERE child.parentCategoryId = Category.id)
  AND (id IN (SELECT source FROM category_merges) OR name IN (
    'Dining & Delivery', 'Utilities & Subscriptions', 'Gifts & Donations', 'Misc / Unknown',
    'Investments', 'Transfers', 'Reimbursements'
  ));

UPDATE CategorizationRule SET active = 0, updatedAt = CURRENT_TIMESTAMP
WHERE active AND categoryId IN (SELECT id FROM Category WHERE NOT active);

DROP TABLE category_merges;
DROP TABLE category_plan;
COMMIT;

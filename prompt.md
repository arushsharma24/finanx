Build a personal finance web app for me.

The goal is to help me understand my monthly money flow across salary cycles: how much I earned, how much I spent, where the money went, what was unusual, how much I invested, how much was left over, and whether I am spending more than expected in certain categories.

This is for an Indian user with multiple credit cards, UPI spends, bank statements, Splitwise/shared expenses, salary income, reimbursements, investments, rent, and irregular purchases.

Core product philosophy

This app should not try to be a generic expense tracker.

It should be a monthly salary-cycle financial cockpit.

The app should answer:

How much money came in this month?
How much did I spend?
How much did I invest?
How much was left over?
Where did my money go by category?
Which categories were unusually high?
What were the major one-time expenses?
What is my expected monthly burn?
What can I afford without disrupting savings/investments?
How is my spending trending over months?

A key accounting principle:

Credit card spend should count as an expense on the transaction date, not when the credit card bill is paid. Credit card bill payments from bank accounts should be treated as transfers/liability settlement, not expenses.

Investments such as SIPs, Zerodha transfers, and INDMoney transfers are not expenses. They are asset transfers and should be shown separately from spending.

App requirements
Tech stack

Use a modern web stack.

Preferred:

Next.js
TypeScript
React
Tailwind CSS
shadcn/ui
SQLite or Postgres
Prisma ORM
Recharts for charts
Local-first or single-user auth is fine for MVP

Prioritize clean architecture and data model over polish.

Main entities

Design the database around these concepts:

Account

Represents a financial source or destination.

Examples:

HDFC Millennia Credit Card
HDFC RuPay Credit Card
Amazon ICICI Credit Card
ICICI Credit Cards
HDFC Bank Account
Cash
Splitwise
Zerodha
SIP
INDMoney US

Fields:

id
name
type: bank_account | credit_card | cash | investment | splitwise | wallet | other
institution
last4 optional
active boolean
notes
Transaction

Every imported or manually entered financial event.

Fields:

id
date
amount
direction: inflow | outflow
account_id
merchant_name
raw_description
normalized_description
type: expense | income | investment | transfer | reimbursement | refund | adjustment | unknown
category_id nullable
subcategory nullable
confidence: high | medium | low | manual
is_shared boolean
splitwise_group optional
exclude_from_spending boolean
exclude_reason optional
source_file_id nullable
notes
created_at
updated_at

Important:

Credit card purchases are expense.
Credit card bill payments are transfer, not expense.
Salary is income.
Reimbursements are reimbursement.
SIP/Zerodha/INDMoney transfers are investment, not expense.
Refunds should reduce the relevant expense category if possible.
Splitwise adjustments should be represented cleanly.
Category

Categories should support personal finance analysis.

Initial categories:

Housing / Rent
Food Delivery
Eating Out / Dates
Groceries
Bike / Fuel / Parking
Alcohol / Cigarettes
Shopping / Clothes
Gadgets / Fitness / Personal Gear
Home / Decor / Furniture
Maid / Services
Utilities
Entertainment / Movies
Travel
Health / Medicine
Gifts / Family
Subscriptions
Reimbursements
Investments
Transfers
Misc / Unknown

Fields:

id
name
parent_category_id nullable
emoji/icon optional
color optional
expected_monthly_amount nullable
active boolean
CategorizationRule

Rules for automatically categorizing transactions.

Fields:

id
match_text
match_type: contains | exact | regex
account_id nullable
merchant_name nullable
category_id
subcategory nullable
transaction_type nullable
priority
active boolean
created_from_manual_action boolean

Examples:

ZOMATO → Food Delivery
SWIGGY → Food Delivery
AMAZON NOW → Groceries
BLINKIT → Groceries
ZEPTO → Groceries
HPCL → Bike / Fuel / Parking
BPCL → Bike / Fuel / Parking
INDIAN OIL → Bike / Fuel / Parking
PVR → Entertainment / Movies
INOX → Entertainment / Movies
MEESHO → Home / Decor / Furniture
RENT → Housing / Rent
MAID → Maid / Services
LIQUOR → Alcohol / Cigarettes
WINE → Alcohol / Cigarettes
SMOKE → Alcohol / Cigarettes
SIP → Investments
ZERODHA → Investments
INDMONEY → Investments
CREDIT CARD PAYMENT → Transfer

Rules should run before AI/manual categorization.

StatementImport

Track imported files.

Fields:

id
filename
source_account_id
file_type: csv | xlsx | pdf | text
import_status
imported_at
row_count
parsed_transaction_count
duplicate_count
error_count
raw_metadata json
MonthlySummary

Can be computed dynamically, but if caching is easier, use a table.

Fields:

id
month
income_total
expense_total
investment_total
transfer_total
reimbursement_total
refund_total
leftover
savings_rate
notes
highlights json
Salary-cycle support

The app should support calendar months first, but design it so salary cycles can be added.

For now, default to month-based reporting:

April 2026
May 2026
June 2026

Later, allow custom cycle:

salary date to next salary date
e.g. April 30 to May 29

Do not hardcode calendar-month assumptions deep into the data model.

Data input

The app should support multiple input methods.

1. Manual transaction entry

A simple form:

date
account
amount
direction
merchant/description
type
category
notes
2. Statement upload

Allow uploading:

Bank account statements
Credit card statements
CSV
XLSX
PDF if feasible
Pasted text as fallback

For MVP, support CSV/XLSX well first. PDF can be a later or best-effort parser.

When importing a statement:

User selects account/source.
User uploads file.
App parses rows into candidate transactions.
App shows a preview table.
App detects columns automatically where possible:
date
description
debit
credit
amount
balance
User can map columns manually if auto-detection fails.
App normalizes transactions.
App detects duplicates.
App applies categorization rules.
App imports into DB.

Duplicate detection should use a reasonable fingerprint:

date
amount
account
normalized description

Allow user to override duplicate detection.

Categorization UX

Build a dedicated categorization queue for uncategorized or low-confidence transactions.

This should feel fast and satisfying, not like filling a spreadsheet.

GTA-style category wheel

For each uncategorized transaction, show one transaction at a time in the center:

merchant/description
amount
date
account/source
suggested category if any

Around it, show a radial category wheel inspired by GTA V weapon selection.

Interaction:

User can click/tap and hold the center button.
A wheel appears around the transaction.
User drags toward a category segment.
Releasing selects the category.
Keyboard shortcuts should also work:
number keys for common categories
Enter to accept suggestion
S to skip
U for unknown
R to create rule from this decision

After categorizing:

Move immediately to next transaction.
Optionally show a quick toast:
“Categorized as Food Delivery”
“Rule created: ZOMATO → Food Delivery”

The wheel should support around 8–12 primary categories. If there are more categories, use nested categories or a secondary selector.

Suggested primary wheel categories:

Food
Groceries
Home
Bike
Shopping
Entertainment
Health
Travel
Alcohol/Cigarettes
Rent/Fixed
Investments
Misc

After selecting a primary category, optionally show subcategories.

Example:

Food → Delivery / Eating Out / Cafe / Dates
Home → Decor / Furniture / Utilities / Maid
Bike → Fuel / Parking / Service
Shopping → Clothes / Gadgets / Personal Gear

Also provide a traditional table-based categorization mode for batch editing.

Rule creation during categorization

When I manually categorize a transaction, ask or provide a quick toggle:

“Create rule for similar transactions?”

Options:

Exact merchant
Contains keyword
Same account + merchant
Do not create rule

Example:

Transaction: ZOMATO LTD BANGALORE
Category selected: Food Delivery

Suggested rule:

If description contains ZOMATO, categorize as Food Delivery.

The app should get smarter over time through rules.

Dashboard

Build a dashboard that shows:

Monthly overview cards

For selected month:

Total income
Total expenses
Total investments
Leftover
Savings rate
Credit card spend
UPI/bank spend
Shared/Splitwise adjustment
Charts

Include:

Category pie chart for selected month
Category bar chart for selected month
Month-over-month spending trend
Actual vs expected spend by category
Income vs expense vs investment over time
Top merchants for selected month
Largest transactions for selected month

Use Recharts.

Expected budget feature

Each category can have an expected monthly amount.

Dashboard should show:

Category	Expected	Actual	Difference

Highlight categories where actual is significantly above expected.

Examples:

Food Delivery expected ₹8,000, actual ₹12,500 → over by ₹4,500
Home expected ₹5,000, actual ₹30,000 → one-time spike
Highlights / insights

Generate simple deterministic insights.

Examples:

“Home spend was unusually high this month because of ₹30,000 in Home transactions.”
“Food Delivery was ₹3,200 above expected.”
“You invested ₹112,000, which is 53.9% of income.”
“Your leftover after expenses and investments was ₹9,591.”
“Top 3 expense categories: Home, Rent, Food.”
“This month had ₹X in one-time expenses.”

No need for LLM integration initially. Use rules and thresholds.

Splitwise support

Build basic Splitwise support conceptually, even if API integration is not done initially.

For MVP, allow manual monthly Splitwise entries:

| Month | Category | Your Share | Notes |

These should be included in category spending, but carefully avoid double-counting.

Need to support this accounting idea:

If I paid for a shared expense on my card, the card transaction is cashflow.
But my personal consumption should only include my share.
If someone owes me money, that should reduce my personal expense.
If I owe someone, that should increase my personal expense.

For now, add a simple Shared Adjustment flow:

Mark transaction as shared.
Enter my share.
App records full transaction for cashflow, but only my share for personal spend analytics.
Difference is treated as receivable/payable adjustment.

Example:

I pay ₹4,000 for groceries, girlfriend owes ₹2,000.

Cashflow outflow: ₹4,000
Personal expense: ₹2,000
Shared receivable: ₹2,000

Similarly, if girlfriend paid ₹3,000 and my share is ₹1,500:

No cashflow from my accounts
Personal expense: ₹1,500
Payable/shared adjustment: ₹1,500

For MVP, support manual monthly category-level Splitwise entries instead of transaction-level integration.

Reports

Create a monthly report page.

For a selected month, show:

Income
Expenses
Investments
Leftover
Savings rate
Category breakdown
Top 10 transactions
Over-budget categories
One-time large expenses
Notes/highlights

Allow exporting this monthly report as CSV or PDF later, but not necessary for first MVP.

Current sample data to seed

Seed the app with this April data:

Income:

Salary: ₹201,251
Reimbursements: ₹6,502
Total income: ₹207,753

Expense/cashflow sources:

Amazon ICICI: ₹5,114.42
HDFC Millennia: ₹16,315
HDFC RuPay: ₹10,213
ICICI CCs: ₹0
UPI: ₹10,385
Rent: ₹18,000
Cash: ₹5,000
Splitwise adjustment: -₹8,866
Home: ₹30,000
Total expenses: ₹86,161.42

Investments:

SIP: ₹52,000
Zerodha: ₹60,000
INDMoney US: ₹0
Total investments: ₹112,000

Computed:

Leftover: ₹9,591.58
Expense rate: expenses / income
Investment rate: investments / income
Leftover rate: leftover / income

Important: In this seed data, some entries are source totals, not actual transaction-level category data. The app should allow both summary-level seed data and transaction-level imported data.

UX goals

The app should feel like a personal cockpit, not corporate accounting software.

Design priorities:

Fast data entry
Easy correction
Good monthly views
Obvious distinction between expense, investment, income, and transfer
Ability to see “where money went”
Ability to compare expected vs actual
Ability to identify unusual months
Ability to improve categorization rules over time

Use clean, minimal UI.

Pages

Build these pages:

/dashboard

Monthly overview and charts.

/transactions

All transactions table with filters:

month
account
category
type
uncategorized only
shared only
search

Actions:

edit transaction
bulk categorize
mark as transfer
mark as investment
mark as shared
exclude from spending
/import

Upload statement and map columns.

Flow:

Select account
Upload file
Preview parsed rows
Map columns
Apply rules
Confirm import
/categorize

One-by-one categorization queue with GTA-style radial wheel.

/rules

Manage categorization rules.

/accounts

Manage accounts and sources.

/categories

Manage categories and expected monthly budget.

/reports/monthly

Monthly report.

MVP scope

Build these first:

Database schema
Account/category/rule setup
Manual transaction entry
CSV/XLSX import with column mapping
Rule-based categorization
Uncategorized transaction queue
GTA-style radial category wheel
Dashboard with monthly summary and charts
Expected vs actual category table
Seed April data

Defer these:

Real bank API integrations
Splitwise API integration
PDF parsing beyond best effort
Authentication complexity
Multi-user support
LLM categorization
Mobile app
Budget forecasting
Net worth tracking
Investment performance tracking
Acceptance criteria

The MVP is successful if I can:

Create accounts for my cards, bank, cash, investments, and Splitwise.
Upload a CSV/XLSX statement.
Map columns to transaction fields.
Import transactions without duplicates.
Categorize uncategorized transactions quickly using the radial wheel.
Create categorization rules from manual decisions.
See April’s income, expenses, investments, and leftover.
See a pie chart of expenses by category for a month.
See category spend vs expected spend.
See which categories were unusually high.
Clearly distinguish expenses from investments and transfers.
Track shared expenses at least manually through Splitwise monthly adjustments.
Implementation guidance

Use a normalized schema. Do not hardcode all dashboard values.

Create utility functions:

normalizeDescription(description)
detectTransactionType(transaction)
applyCategorizationRules(transaction, rules)
detectDuplicate(transaction)
computeMonthlySummary(month)
computeCategorySpend(month)
computeExpectedVsActual(month)
generateMonthlyInsights(month)

Be careful with signs:

Inflows positive for income.
Outflows can be stored as positive amounts with direction = outflow, or negative amounts, but choose one convention and use it consistently.
Prefer positive amount plus explicit direction.

Use transaction type and direction instead of relying only on sign.

Important UX/accounting rules
Credit card bill payment is not an expense.
Investment transfers are not expenses.
Reimbursements are not salary, but are income-like inflows.
Refunds reduce spending.
Shared expenses need personal-spend handling.
Transfers between my accounts should not affect spending.
Category charts should exclude investments and transfers by default.
Dashboard should show expenses and investments separately.
One-time large expenses should be highlighted, not hidden.

Build the first version in a way that is useful even with imperfect categorization.

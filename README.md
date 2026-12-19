# Finanx

Finanx is a local personal finance app. Import bank and card statements to see what you earned, spent, and invested each month. Your ledger lives in SQLite.

![Monthly dashboard with earned, spent, and invested totals and a comparison with the previous month](docs/screenshots/dashboard.png)

## Run locally

Use Node.js 22.13 or newer.

```sh
cp -n .env.example .env
npm ci
npm run db:setup
npm run dev
```

Open [localhost:3000](http://127.0.0.1:3000).

## Review a month

1. **Accounts** — Add your bank accounts and credit cards.
2. **Import** — Upload CSV or Excel statements, or unlocked HDFC and ICICI credit-card PDFs. Check the preview, confirm the import, and review monthly statement coverage.
3. **Review** — Resolve items that change your totals, such as card repayments and investment contributions. Categorize purchases when you want a more detailed breakdown.
4. **Month** — Compare months and click a total to see the transactions behind it. Use **Transactions** for custom filters and grouped totals.

## Organize spending

Choose a category such as **Dining** or add detail with **Dining › Friends**. Under **Categories**, expand a parent to edit individual monthly targets. Its spending includes purchases assigned directly to it and each subcategory once. Select the parent to see all those transactions together.

For an existing ledger, back up the SQLite file before running `npm run db:setup`. The migration keeps historical assignments on ambiguous labels. Expand **Archived labels** to review them. Archived targets are inactive. Under **Rules**, choose a replacement category and select **Resume** to use a paused expense rule for future imports.

For cleanup, choose **Categories → Edit categories**. Expand a parent to manage its subcategories. Delete an unused label by selecting **Delete** and confirming. Remove children and clear saved targets first. Transactions, rules and adjustments protect labels they reference.

## Review investments

Open a month and choose **Invested** for net bank contributions. **Portfolio** accumulates units across months. Use **Holdings & links** on a bank entry to connect one or more purchases or sales, even across months. Linking never creates another cash transaction. Use **Change type** to set an investment destination when a bank description is ambiguous.

In **Portfolio**, choose mutual funds, Zerodha, INDmoney or Charles Schwab (CSCO). Add entries manually or upload the first sheet of a CSV or Excel file using the [template](public/portfolio-template.csv). Preview and confirm each batch. For example, an INDmoney file could contain these rows.

```csv
Date,Symbol,Action,Units,Price,USD/INR,Trade ID
2026-10-01,ABC,Opening,1,,,
2026-11-05,ABC,Buy,0.5,40,,trade1
2026-11-12,ABC,Sell,0.25,41,,trade2
2026-11-30,ABC,Quote,,42,85,
```

- Keep the symbol or scheme name consistent. Use opening units once for holdings acquired before your imported history. Omit cash movements and dividends. Enter reinvested units as purchases.
- Include stable trade IDs for identical fills. Avoid entering the same purchase in a manual fund allocation and a trade file. Use **Activity** to remove incorrect entries.
- Use dated **Quote** rows for valuations. Supply INR prices for Indian holdings and USD prices with INR per USD for US holdings. Finanx uses the latest quote through the selected date. Positions without adequate history, prices or exchange rates are flagged and excluded from the subtotal.

## Review transfers

Use **Review → Transfers** for card bills and moves between your accounts. Confirm suggested pairs after checking the preview, or mark a single entry as Transfer when only one statement is available. Both legs stay outside the three monthly totals. Use **Unlink and restore** to reverse a match. Reimbursements appear separately from Earned.

For someone’s share of rent, a meal or a gift, edit the incoming credit in **Transactions**, choose **Split Settlement**, select the original expense and save. The credit keeps its bank date. It reduces Spent in the original expense month and category, even across years. Multiple people can pay back the same expense. If you already recorded your personal share or excluded the original expense, the linked credit has no additional effect on spending. Unlinked repayments and merchant refunds reduce spending when received.

## Demo

All screenshots use sample data.

### Transactions

![Transaction filters and spending totals grouped by category](docs/screenshots/transactions.png)

### Review

![Review queue with proposed repayment and investment corrections](docs/screenshots/review.png)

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

## Demo

All screenshots use sample data.

### Transactions

![Transaction filters and spending totals grouped by category](docs/screenshots/transactions.png)

### Review

![Review queue with proposed repayment and investment corrections](docs/screenshots/review.png)

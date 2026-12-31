# Finanx

Finanx is a local personal finance app for making sense of bank and card statements. See what you earned, spent, and invested, trace each total back to the ledger, and track holdings across accounts. Your ledger lives in SQLite.

[Run locally](#run-locally) · [Try the demo](#try-the-demo) · [Browse screenshots](#screenshots)

![Finanx Overview showing November cash flow, dividends under Earned, and the change in spending from October](docs/screenshots/dashboard.png)

| What you want to do | Where to go |
| --- | --- |
| Import statements and check refund matches or duplicates | **Import** |
| Compare months and see which categories drove the change | **Overview** |
| Ask a ledger question or preview a bulk category edit | **Chat** with local Ollama |
| Confirm card repayments and inspect proposed type changes | **Review** |
| Reuse a workbook layout and value holdings across brokers | **Portfolio** |

## Run locally

Use Node.js 22.13 or newer.

```sh
cp -n .env.example .env
npm ci
npm run db:setup
npm run dev
```

Open [localhost:3000](http://127.0.0.1:3000), then add your accounts and cards. To update an existing installation, back up its SQLite file before running `npm run db:setup`.

## Try the demo

Open [docs/demo/index.html](docs/demo/index.html) directly in your browser from a local checkout. The demo runs with fictional data and needs only a browser.

1. Start in **Overview** and open **Earned** to see the dividend in November's ledger.
2. In **Import**, unlock the sample workbook, link the Harbor Books credit to its purchase, and confirm. Open **Overview** again to see Spent fall by ₹1,270.
3. In **Review**, confirm the card repayment to remove ₹5,570 from November spending. In **Chat**, try the spending comparison or select which Field Café expenses to move to Dining.
4. In **Portfolio**, preview the trade worksheet and remember its layout. **Reset demo** restores the starting state.

## Review a month

1. **Accounts** — Add your bank accounts and credit cards.
2. **Import** — Upload CSV or Excel statements, or HDFC and ICICI credit-card PDFs. If a PDF or `.xlsx` file asks for a password, enter it beside the file and choose **Upload and review** again. Finanx uses the password for that upload attempt only. Check the preview for category suggestions and possible refunds. You can link a refund to its purchase before confirming. The receipt lists debit and credit totals, duplicates and skipped rows, and links to the ledger for every month covered.
3. **Review** — Resolve items that change your totals, such as card repayments and investment contributions. Categorize purchases when you want a more detailed breakdown.
4. **Overview** — Compare all recorded activity or choose **Same sources** to compare accounts with statement or transaction evidence in both months. Click **Earned**, **Spent**, or **Invested** to see the entries behind each total. Dividend credits appear under **Earned → Dividends**. Coverage indicators show which totals are partial. Switch to **Year** or **5 years** for a longer view.
5. **Transactions** — Filter or edit entries and group totals by category, account or other dimensions. **Uncategorized** and low-confidence entries have separate filters. Totals cover all matching rows across pages.

## Organize spending

Choose a category such as **Dining** or add detail with **Dining › Friends**. Under **Categories**, expand a parent to edit individual monthly targets. Its spending includes purchases assigned directly to it and each subcategory once. Select the parent to see all those transactions together.

Category migrations keep historical assignments on ambiguous labels. Expand **Archived labels** to review them. Archived targets are inactive. Under **Rules**, choose a replacement category and select **Resume** to use a paused expense rule for future imports.

For cleanup, choose **Categories → Edit categories**. Expand a parent to manage its subcategories. Delete an unused label by selecting **Delete** and confirming. Remove children and clear saved targets first. Transactions, rules and adjustments protect labels they reference.

## Try local AI

Start Ollama on this computer. Finanx sends AI requests to `127.0.0.1:11434` and accepts local models. One generation runs at a time per app process, with up to eight waiting. The two-minute limit includes queue time.

### Ask about your ledger

Run `ollama pull gemma4:12b` and open **Chat**. Choose a month or year, then ask why spending changed, check for possible duplicates, or find uncategorized expenses. Replies can include evidence tables and links back to the source ledger view.

To make a bulk edit, ask for a specific merchant or description and category, such as “Categorize Field Café as Dining.” Check the matching expenses and apply only the rows you select. Changing periods starts a new chat, and leaving the page clears the conversation.

Open **Settings → AI playground** to try the category benchmark with synthetic examples and all active category paths. Fast defaults to `qwen3.5:4b`. Deep defaults to the installed `gemma4:12b` if available, or `qwen3.5:9b`. Choose installed models and save the profiles in this browser. Playground responses are for testing only.

### Review suggested categories

Go to **Review → AI category assistant**. Choose Fast or Deep and request suggestions for up to five expenses. Suggestions use the amount, description, display name, notes, active category paths and prior categories you confirmed for the same payee on the same account. Eligible unclear expenses of ₹25 or less can get an **Other** or **Miscellaneous** suggestion. Choose **Archived labels only** to focus on older labels. The assistant skips manual decisions, credits and other transaction types.

Read the reasons as suggestions. Change any category in the dropdown, then tick **Apply** beside each choice you approve. **Apply selected and continue** saves those categories as manual decisions. Return to the start to revisit unchecked expenses. No model output creates a rule or changes transaction types.

### Check an import

After selecting a PDF in **Import**, choose **Identify PDF with local AI** for an issuer and statement type estimate. The Deep profile receives up to 20 lines from page one with digits hidden. Finanx can suggest an existing card from matching statement details. For supported PDFs, the preview names the parser used.

For bank and card CSV or Excel files, open **Change column mapping** and choose **Suggest columns with local AI**. Only column headings go to Deep. Review the proposal before choosing **Use suggested columns**, check date order and signs, then **Build preview**. Import confirmation remains a separate step.

The preview can also surface category suggestions from confirmed history and refund candidates from the statement or ledger. Choose a match to link the credit and carry over the purchase category, or keep the current transaction type.

## Review investments

Open a month and choose **Invested** for net bank contributions. **Portfolio** accumulates units across months. Use **Holdings & links** on a bank entry to connect one or more purchases or sales, even across months. Linking never creates another cash transaction. Use **Change type** to set an investment destination when a bank description is ambiguous.

In **Portfolio**, choose mutual funds, Zerodha, INDmoney, or Charles Schwab (CSCO). Add entries manually or upload a CSV or Excel file using the [template](public/portfolio-template.csv). For broker exports, choose the worksheet, header row and columns, then stop at a footer label or set the last data row. **Remember this layout** reuses the mapping when later files from that source match the worksheet and headers. Preview and confirm each batch.

An INDmoney file could contain these rows.

```csv
Date,Symbol,Action,Units,Price,USD/INR,Trade ID
2026-10-01,ABC,Opening,1,,,
2026-11-05,ABC,Buy,0.5,40,,trade1
2026-11-12,ABC,Sell,0.25,41,,trade2
2026-11-30,ABC,Quote,,42,85,
```

- Keep the symbol or scheme name consistent. Use opening units once for holdings acquired before your imported history. Record cash dividends through bank statements and enter reinvested units as portfolio purchases.
- Include stable trade IDs for identical fills. Avoid entering the same purchase in a manual fund allocation and a trade file. Use **Activity** to remove incorrect entries.
- The current portfolio looks up daily stock closes from Yahoo Finance, published fund NAVs from AMFI, and USD/INR reference rates from Frankfurter. Use exchange tickers for stocks. Zerodha symbols default to NSE, and you can use a `.BO` suffix for BSE. Use the full scheme name including plan and option, AMFI scheme code, or ISIN for funds.
- Use dated **Quote** rows for historical months, unavailable prices, or manual overrides. Supply INR prices for Indian holdings and USD prices with INR per USD for US holdings. A saved quote takes precedence over an online price dated the same day or earlier. Positions without adequate history, prices or exchange rates are flagged and excluded from the subtotal.

## Review transfers

Use **Review → Transfers** for card bills and moves between your accounts. Confirm suggested pairs after checking the preview, or mark a single entry as Transfer when only one statement is available. Both legs stay outside the three monthly totals. Use **Unlink and restore** to reverse a match. Reimbursements appear separately from Earned.

For someone’s share of rent, a meal or a gift, edit the incoming credit in **Transactions**, choose **Split Settlement**, select the original expense and save. The credit keeps its bank date. It reduces Spent in the original expense month and category, even across years. Multiple people can pay back the same expense. If you already recorded your personal share or excluded the original expense, the linked credit has no additional effect on spending. Unlinked repayments and merchant refunds reduce spending when received.

## Screenshots

Screenshots show the current app with a fictional ledger.

### Chat

![Local Chat comparing November spending with October and showing the category drivers](docs/screenshots/chat.png)

### Import

![Statement upload prompting for the password to a sample Excel workbook](docs/screenshots/import.png)

### Portfolio

![Portfolio showing sample holdings, their saved quotes, and workbook layout controls](docs/screenshots/portfolio.png)

### Transactions

![Earned drilldown showing salary, bonus, and the dividend credit in the ledger](docs/screenshots/transactions.png)

### Review

![Repayment review showing how confirming a suggested transfer changes November spending](docs/screenshots/review.png)

## Publish the demo

Set **Settings → Pages → Source** to **GitHub Actions** and run **Deploy Finanx demo** in the Actions tab. The workflow publishes `docs/demo` and reports the public URL. Future demo changes on `main` deploy automatically.

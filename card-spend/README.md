# Card Spend

A local dashboard that reads credit-card statement exports from folders. It has no database or account setup. Statement files and card metadata are ignored by Git.

## Start

From this directory, with Node.js 22.13 or newer:

    npm ci
    npm start

Open [http://127.0.0.1:4173](http://127.0.0.1:4173). Installing the spreadsheet reader requires internet access once. The dashboard runs offline and listens on the loopback interface. It does not send statements anywhere, and the browser receives summary totals and file status, without transaction descriptions. Stop it with Ctrl+C.

## Add a card

Every folder under credit_cards needs a card.json with a parser before its statements can be counted. For example:

    credit_cards/
      hdfc-millennia/
        card.json
        2026-11.pdf
      amazon-icici/
        card.json
        2026-11.csv

For HDFC Millennia:

    {"name":"HDFC Millennia","parser":"hdfc-billed-pdf"}

Supported parsers:

| Parser | Files |
| --- | --- |
| hdfc-billed-pdf | Unlocked HDFC billed-statement PDFs with a selectable domestic transaction table |
| table | CSV, XLSX, or XLS exports with separate transaction columns |
| hdfc-billed-excel | HDFC XLSX or XLS exports with the packed billed-statement layout |

Choose one parser per card folder. To add a new PDF layout, add a reader and register its profile in statements.mjs. The HDFC parser reads domestic INR rows by transaction date, so a billing-cycle export can contribute to more than one calendar month.

For a table export with custom headers and positive signed amounts meaning credits:

    {
      "name": "Example Card",
      "parser": "table",
      "dateOrder": "DMY",
      "positiveMeans": "credit",
      "sheet": "Transactions",
      "columns": {
        "date": "Booking Date",
        "description": "Merchant Details",
        "amount": "Billed in INR",
        "direction": "CR/DR"
      },
      "excludeContains": ["payment via mobile banking"],
      "refundContains": ["merchant credit"]
    }

Use only the settings needed by your export. The table parser detects standard date, description, amount, and debit or credit headers. Dates default to DMY, with MDY, ISO, and Excel date cells also supported. Without an explicit direction, positive amounts are charges by default. Available mappings are date, description, amount, debit, credit, direction, and currency. If sheet is omitted, the first matching worksheet is used. Use INR billed amounts. The dashboard does not perform currency conversion or OCR.

Click **Refresh statements** after adding, replacing, or removing files. For overlapping exports, prefer one consolidated export when available. The app matches overlaps within a card by date, description, amount, and classification. It keeps repeated identical rows within a single export, though identical purchases split across different exports can be merged.

## Read the totals

Rolling 12 months starts at the latest recorded month and allows a different ending month. You can also select January–December or April–March. Net card spend subtracts identified refunds from charges. Identified card repayments and unclassified credits are excluded. Review file warnings and spot-check an export’s amounts and signs before relying on yearly totals. A month with no rows is shown as a dash. Even a month with rows can be incomplete if some statements are missing.

Run npm test to check parsing and reporting against synthetic files.

import { expect, it } from "vitest";
import { buildImportPreview, detectColumnMapping, inspectImportRows, parseWorkbookFile, summarizeImportMonths } from "./import";

it("imports clear dividend inflows as income without treating debits or reversals as income", () => {
  const headers = ["Date", "Description", "Debit", "Credit"];
  const preview = buildImportPreview({
    rawData: { headers, rows: [
      ["03/12/2026", "NEFT ZERODHA DIVIDEND", "", "200"],
      ["03/12/2026", "CEMTEX DEP ACHCR EXAMPLE FIN DIV 123", "", "100"],
      ["03/12/2026", "UPI DIVIDEND", "", "50"],
      ["03/12/2026", "DIVIDEND REVERSAL", "", "50"],
      ["03/12/2026", "DIVIDEND ADJUSTMENT", "10", ""]
    ] },
    mapping: detectColumnMapping(headers),
    accountId: "bank",
    accountType: "bank_account",
    dividendCategoryId: "dividends",
    rules: [],
    existingTransactions: []
  });
  expect(preview.map(({ type }) => type)).toEqual(["income", "income", "income", "refund", "expense"]);
  expect(preview.map(({ categoryId }) => categoryId)).toEqual(["dividends", "dividends", "dividends", null, null]);
});

it("uses day-first bank dates, preserves credit direction, and keeps NEFT payments in the ledger", () => {
  const headers = ["Txn Date", "Narration", "Withdrawal Amt", "Deposit Amt"];
  const preview = buildImportPreview({
    rawData: { headers, rows: [
      ["03/12/2026", "NEFT rent payment", "18,000.00", ""],
      ["04/12/2026", "Splitwise settlement", "", "500.00"],
      ["05/12/2026", "Salary", "", "40000"],
      ["31/11/2026", "Invalid date", "", "25"]
    ] },
    mapping: detectColumnMapping(headers),
    accountId: "bank",
    accountType: "bank_account",
    rules: [],
    existingTransactions: []
  });
  expect(preview.map(({ date, type, direction, amount }) => [date.slice(0, 10), type, direction, amount])).toEqual([
    ["2026-12-03", "expense", "outflow", 18000],
    ["2026-12-04", "split_settlement", "inflow", 500],
    ["2026-12-05", "income", "inflow", 40000]
  ]);
});

it("uses card repayment and credit types without turning card credits into income", () => {
  const headers = ["Date", "Description", "Amount", "CR/DR"];
  const preview = buildImportPreview({
    rawData: { headers, rows: [
      ["30/11/2026 19:45", "Coffee", "250 DR", ""],
      ["01/12/2026", "Autopay thank you", "1500", "CR"],
      ["02/12/2026", "FUEL SURCHARGE WAIVER", "20", "CR"],
      ["03/12/2026", "Merchant credit", "225", "CR"]
    ] },
    mapping: detectColumnMapping(headers),
    accountId: "card",
    accountType: "credit_card",
    rules: [],
    existingTransactions: []
  });
  expect(preview.map((row) => row.type)).toEqual(["expense", "transfer", "refund", "unknown"]);
  expect(preview[0].date).toBe("2026-11-30T19:45:00.000Z");
});

it("reads HDFC billed CSV transactions and excludes the statement summary", async () => {
  const file = new File([[
    "Opening Bal~|~Purchases / Debits",
    "500.00~|~1,250.00",
    "Transaction type~|~Primary / Addon Customer Name~|~DATE~|~Description~|~AMT~|~Debit /Credit~|~REWARDS~|~",
    "Domestic~|~Cardholder~|~15/11/2026 21:44:47~|~UPI-Shop, Market~|~1,250.00~|~~|~~|~",
    "Domestic~|~Cardholder~|~03/12/2026 07:08:57~|~AUTOPAY THANK YOU~|~500.00~|~Cr~|~~|~",
    "Domestic~|~Cardholder~|~04/12/2026 08:00:00~|~Shop~|~10.00~|~unexpected~|~~|~",
    "Reward Points Summary",
    "Opening Balance~|~Closing Balance",
    "100~|~125"
  ].join("\r\n")], "Billedstatement.csv");

  const rawData = await parseWorkbookFile(file);
  const { previewRows, rowIssues } = inspectImportRows({
    rawData,
    mapping: detectColumnMapping(rawData.headers),
    accountId: "rupay",
    accountType: "credit_card",
    rules: [],
    existingTransactions: []
  });
  expect(previewRows.map(({ rawDescription, amount, direction, type }) => [rawDescription, amount, direction, type])).toEqual([
    ["UPI-Shop, Market", 1250, "outflow", "expense"],
    ["AUTOPAY THANK YOU", 500, "inflow", "transfer"]
  ]);
  expect(rowIssues).toEqual([{ row: 3, reason: "Unrecognized debit or credit marker “unexpected”." }]);
});

it("prefers an explicit debit/credit column over the transaction type", () => {
  expect(detectColumnMapping(["Transaction type", "Debit /Credit"]).direction).toBe("Debit /Credit");
});

it("finds a transaction table after the CSV preamble and reads the billed amount and sign", async () => {
  const header = "Date,Sr.No.,Transaction Details,Reward Point Header,Intl.Amount,Amount(in Rs),BillingAmountSign";
  const file = new File([[
    "Account no:,0000",
    'Address:,"Address line 1\nAddress line 2"',
    "Transaction Details:",
    header,
    "1234XXXXXXXX5678",
    '18/11/2026,1,"Shop, Market",1,100.00,50.00,',
    header,
    "1234XXXXXXXX9012",
    "28/11/2026,2,Refund,0,0,25.00,CR",
    "29/11/2026,3,Bad amount,0,0,n/a,"
  ].join("\r\n")], "ICICI.CSV");

  const rawData = await parseWorkbookFile(file);
  const { previewRows, rowIssues } = inspectImportRows({
    rawData,
    mapping: detectColumnMapping(rawData.headers),
    accountId: "amazon",
    accountType: "credit_card",
    rules: [],
    existingTransactions: []
  });
  expect(previewRows.map(({ rawDescription, amount, direction }) => [rawDescription, amount, direction])).toEqual([
    ["Shop, Market", 50, "outflow"],
    ["Refund", 25, "inflow"]
  ]);
  expect(previewRows.map((row) => row.dataRow)).toEqual([1, 2]);
  expect(rowIssues).toEqual([{ row: 3, reason: "Invalid amount “n/a”." }]);
});

it("reconciles overlapping monthly and annual layouts without dropping a second identical purchase", async () => {
  const monthly = await parseWorkbookFile(new File([
    "Date,Description,Amount,Direction\n12/01/2026,Corner-Shop,75.00,DR"
  ], "monthly.csv"));
  const annual = await parseWorkbookFile(new File([
    "Annual transactions\nTransaction Date,Transaction Details,Debit Amount,Credit Amount\n" +
    "12/01/2026,Corner Shop,75.00,\n12/01/2026,Corner Shop,75.00,\n" +
    "12/01/2026,Corner Shop,,75.00\n21/11/2026,Book Shop,112.50,"
  ], "annual.csv"));
  const account = { accountId: "card", accountType: "credit_card" as const, rules: [] };
  const earlier = buildImportPreview({
    ...account,
    rawData: monthly,
    mapping: detectColumnMapping(monthly.headers),
    existingTransactions: []
  }).map((row) => ({ ...row, date: new Date(row.date), accountId: account.accountId }));
  const rows = buildImportPreview({
    ...account,
    rawData: annual,
    mapping: detectColumnMapping(annual.headers),
    existingTransactions: [...earlier, { ...earlier[0], accountId: "another-card" }]
  });

  expect(rows.map((row) => row.duplicate)).toEqual([true, false, false, false]);
  expect(summarizeImportMonths(rows, (row) => row.duplicate)).toEqual([
    { month: "2026-01", count: 3, duplicates: 1, additions: 2, debits: 150, credits: 75, netDebit: 75 },
    { month: "2026-11", count: 1, duplicates: 0, additions: 1, debits: 112.50, credits: 0, netDebit: 112.50 }
  ]);
  expect(summarizeImportMonths(rows, () => false).map((month) => month.additions)).toEqual([3, 1]);
});

it("keeps unmatched SIPs, purchases and redemptions pending and broker cash movements outside totals", () => {
  const headers = ["Date", "Description", "Amount", "Activity"];
  const activities = ["SIP", "Lump sum", "Redemption", "Deposit", "Withdrawal", "Unmapped"];
  const { previewRows, rowIssues } = inspectImportRows({
    rawData: { headers, rows: activities.map((activity) => ["05/12/2026", "Investment statement", "500", activity]) },
    mapping: detectColumnMapping(headers),
    accountId: "broker",
    accountType: "investment",
    rules: [],
    existingTransactions: []
  });

  expect(previewRows.map(({ type, direction }) => [type, direction])).toEqual([
    ["unknown", "outflow"],
    ["unknown", "outflow"],
    ["unknown", "inflow"],
    ["transfer", "inflow"],
    ["transfer", "outflow"]
  ]);
  expect(rowIssues).toEqual([{ row: 6, reason: "Unrecognized investment activity “Unmapped”." }]);
});

it("reads the signed charge and repayment rows in an ICICI annual export and stops before bank messages", async () => {
  const rawData = await parseWorkbookFile(new File([[
    "Transaction Details:",
    "Date,Sr.No.,Transaction Details,Reward Point Header,Intl.Amount,Amount(in Rs),BillingAmountSign",
    "1234XXXXXXXX5678",
    "01-APR-25,1,Shop,8,0.00,161.50,161.50",
    '28-APR-25,2,BBPS Payment received,0,0.00,"-3,689.00","-3,689.00"',
    "29-APR-25,3,Invalid sign,0,0.00,42.00,2.00",
    "MESSAGE Details:",
    '"SRNO,LAST_UPD_DT,MESSAGE"',
    "1,2018-07-05 00:00:00.0,Bank message"
  ].join("\n")], "annual.CSV"));
  const { previewRows, rowIssues } = inspectImportRows({
    rawData,
    mapping: detectColumnMapping(rawData.headers),
    accountId: "amazon",
    accountType: "credit_card",
    rules: [],
    existingTransactions: []
  });
  expect(previewRows.map(({ date, amount, direction, type }) => [date.slice(0, 10), amount, direction, type])).toEqual([
    ["2025-04-01", 161.50, "outflow", "expense"],
    ["2025-04-28", 3689, "inflow", "transfer"]
  ]);
  expect(rowIssues).toEqual([{ row: 3, reason: "Unrecognized debit or credit marker “2.00”." }]);
});

it("distinguishes explicit single-leg transfers, card charges and ordinary payments", () => {
  const headers = ["Date", "Description", "Amount", "CR/DR"];
  const classify = (accountType: "bank_account" | "credit_card", rows: string[][]) => buildImportPreview({
    rawData: { headers, rows: rows.map(([label, sign]) => ["2026-11-05", label, "500", sign]) },
    mapping: detectColumnMapping(headers), accountId: "account", accountType, rules: [], existingTransactions: []
  }).map((item) => item.type);
  expect(classify("bank_account", [
    ["NEFT transfer to self", "DR"], ["IMPS from own account", "CR"], ["CC BILL PAYMENT", "DR"],
    ["CC PAYMENT FEE", "DR"], ["UPI transfer", "CR"], ["UPI AUTOPAY merchant", "DR"]
  ])).toEqual(["transfer", "transfer", "transfer", "expense", "unknown", "expense"]);
  expect(classify("credit_card", [
    ["BBPS Payment received Ref#12345678", "CR"], ["PAYMENT THANK YOU", "CR"], ["Annual fee", "DR"], ["Merchant refund", "CR"]
  ])).toEqual(["transfer", "transfer", "expense", "refund"]);
});

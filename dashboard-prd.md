# Finanx dashboard and transaction explainability

## Product goal

Open the dashboard on the previous calendar month, understand what makes up Earned, Spent, and Invested, and explain changes between months down to individual transactions. Preserve the statement ledger so each number can be traced back to its source.

## Findings from October and November 2026

The following amounts come from the local ledger using the current dashboard calculations. Both months have incomplete coverage under the dashboard’s review rules.

| Metric | October | November | November minus October |
| --- | ---: | ---: | ---: |
| Earned | ₹2,88,719.95 | ₹2,51,842.61 | −₹36,877.34 |
| ↳ Recorded salary | ₹2,32,381.00 | ₹2,32,381.00 | ₹0.00 |
| ↳ Other inflows currently classified as income | ₹56,338.95 | ₹19,461.61 | −₹36,877.34 |
| Spent | ₹3,86,976.97 | ₹3,33,734.64 | −₹53,242.33 |
| Invested recorded | ₹0.00 | ₹0.00 | ₹0.00 |

The Earned change consists of ₹37,811.95 less in UPI inflows classified as income and ₹1,814.00 less in bank interest, offset by a ₹2,748.61 merchant-labelled bank credit classified as income. The purpose of the UPI credits and the merchant credit needs review. The ledger classifications alone cannot establish whether these credits were earnings, reimbursements, settlements, or refunds. Recorded zero investment activity still needs coverage confirmation.

**Card payments are adding to Spent in both months.** Finanx currently uses the transaction type to decide what to count. A recognised card payment credit is a transfer. Its bank debit must also be classified as a transfer for both sides to contribute zero to Earned, Spent, and Invested. Normalization recognizes some payment descriptions, but the ledger has no durable link between the two sides. Import deduplication is scoped to the account and serves a different purpose.

| Month | Likely pairs | Bank debits counted in Spent | Spent if those debits are confirmed and corrected |
| --- | ---: | ---: | ---: |
| October | 2 | ₹37,081.14 | ₹3,49,895.83 |
| November | 3 | ₹50,726.50 | ₹2,83,008.14 |

Each candidate has the same amount, opposite bank/card directions, the same date, and payment wording on both sides. The bank descriptions use masked card autopay or Google Pay bill-payment descriptors. The card rows say Autopay Thank You or BBPS Payment Received. All five card legs are transfers and all five bank legs are expenses. The figures above isolate the effect of those five debits. Other classifications and missing records could affect the totals. No financial rows were changed during the audit.

The app also calculates an internal transfer total by adding the unsigned amounts. Classifying both legs correctly fixes the dashboard metrics, but a future transfer rollup would still need to count a linked payment once while keeping both ledger entries.

## Current navigation and reporting gaps

- **Dashboard.** The month view has spending charts, largest transactions, and a coverage link. Earned, Spent, and Invested explain their general definitions. There is no direct drilldown from a number to its contributors. Year and five-year rows link through the period label.
- **Transactions.** Month, account, category, type, search, and review filters help locate ledger rows. The Amount column displays unsigned amounts with direction conveyed by styling. Filtering for Expense does not capture the refunds, splits, and adjustments that contribute to Spent.
- **Monthly Report.** It includes reimbursements in Income and uses net investment activity for Investments. The dashboard uses earned income after removing reimbursements and displays gross investment contributions separately from withdrawals. Spending category and source views use their own adjustment types. Top merchants sums gross expense amounts, including the gross amounts for shared expenses with a recorded personal share.

## Proposed work

| ID | Priority | Proposal | Depends on |
| --- | --- | --- | --- |
| D1 | Done | Open Dashboard on Month with the previous calendar month selected | Existing period picker |
| D2 | P0 | Review and correct the five historical card repayment candidates | Confirm statement pairs |
| D3 | P0 | Generate reconciled contributions for the three dashboard metrics | Existing reporting calculations |
| D4 | P0 | Make metric totals clickable and introduce a Transactions contribution view | D3 |
| D5 | P1 | Add month-over-month comparisons with drivers and coverage context | D3, D4 |
| D6 | P1 | Suggest and link repayments during import and historical review | Existing import and review flows |
| D7 | P1 | Show why data is partial and link to the specific review queue | Existing coverage records |
| D8 | P2 | Align Dashboard charts and Monthly Report definitions | D3 |
| D9 | P2 | Improve ledger navigation and bulk review | Can ship independently |

### D1. Default dashboard period

Landing on Dashboard selects Month and the previous calendar month in Asia/Kolkata. December opens November. January opens December of the prior year. Explicit period links and the month picker can open the current month or another valid month. Year and 5 years remain accessible. If the previous month has no records, show its coverage and empty state so missing imports are visible.

### D2. Historical repayment review

Review the five candidates together with both statement descriptions, dates, amounts, and accounts visible. On confirmation, classify the bank debits as transfers, preserve both original statement rows, and let the user see the resulting Spent changes. Review other potentially misclassified bank credits and card credits as a separate queue. Do not infer a refund or reimbursement from a merchant or payer name alone.

**Acceptance.** For each confirmed pair, the original purchases remain in their posting months. Both repayment rows contribute ₹0.00 to the three metrics. Rerunning the review or reimporting an overlapping statement does not create another repayment or repeat a correction.

### D3. One contribution calculation per metric

Return signed contributions with source IDs, posting month, reason, and available category and account metadata. Include summary-level and shared adjustment records with their own source labels. Use the same contributions for the dashboard, detail totals, and comparison. Preserve existing treatment of reimbursements, withdrawals, refunds, shared personal shares, exclusions, and linked settlements.

| Metric | Breakdown | Contribution rules |
| --- | --- | --- |
| Earned | Income source or category, plus uncategorized income | Income inflows and applicable summary adjustments. Reimbursements can appear separately for context. |
| Spent | Category first, with account and merchant options | Personal expense amounts, refunds, split settlements, shared adjustments, and applicable summary adjustments. Show exclusions and settlements already reflected in personal share as zero-impact context where useful. |
| Invested | Investment account or instrument where known | Gross contributions including applicable summary adjustments. Show withdrawals separately and make net investment an explicit secondary number. |

**Acceptance.** Contributors sum to the card amount at paise precision, including for historical months that have only adjustment records. Months with unreviewed coverage or no records follow the dashboard’s display rules. Tests cover manual adjustments, uncategorized rows, cross-month settlements, and a linked settlement whose original expense already uses a personal share.

### D4. Dashboard-to-Transactions drilldown

Make Earned, Spent, and Invested activate a shareable detail view in Transactions. Preserve the month and metric in the URL. Show total, coverage, top groups, and the contributing rows. Selecting a group narrows the list and shows its subtotal alongside the full metric total. Expose statement amount and signed impact on the metric when they differ.

Provide a source link, reason for inclusion, and edit action for each transaction. Render adjustments with their own labels and origin. Keep the selected month, metric, and filters when returning from an edit. The regular Transactions ledger remains available from the same page.

**Acceptance.** From a monthly card, reach the reconciled list in one click and a source record or edit in one more. Reloading a link preserves its scope. Empty, filtered-empty, and partially covered periods have distinct messages. Clicking a year-view metric cell opens that metric for the corresponding month once the month drilldown is available.

### D5. Compare months and explain the change

Show the previous calendar month by default and let the user choose another month. Start with the signed rupee difference next to each metric. Provide a driver table with rows such as Salary, Interest, Other income, a spending category, or an investment account. Each driver shows both amounts and its change. Rank by absolute impact and roll smaller groups into an expandable Other row. Link each side to its contributors.

**Acceptance.** Driver changes add up to the headline difference. The existing October-to-November Earned example can show flat salary and the recorded decrease in other inflows. Partial coverage appears for each affected metric and month. Label current-month comparisons as in progress. Omit percent change when the baseline is zero or missing. When either month has no records, report the comparison as unavailable for that metric.

### D6. Repayment matching during import and review

Use explicit repayment descriptors, bank outflow and card inflow, amount, references or card identifiers when available, and a bounded posting-date window to suggest a pair. Search existing records and neighboring months so the order of statement imports does not matter. Use the existing related-transaction interface as a starting point and show the evidence beside each candidate.

Start with user confirmation. A clearly identified single leg can be classified as a transfer while its counterpart is missing. Ambiguous or conflicting candidates remain in review. Confirm both leg classifications and the link atomically. Enforce one confirmed counterpart per row for the first release, allow unlink and correction, and preserve both original account records. Candidate matching should never join rows on amount alone.

**Acceptance.** A cross-month repayment stays out of dashboard metrics in both months. A merchant refund, fee waiver, duplicate statement row, or equal-value unrelated debit does not become a payment pair. Two candidates of equal strength require review. A linked pair appears as one payment in any repayment rollup and two rows in account history. Partial or combined payments can be classified manually in the initial release.

### D7. Coverage and classification review

Show data status near each metric, with missing or unreviewed statements and unresolved types listed by month and account. Make the issue actionable with links to the relevant import coverage or categorization queue. Show possible misclassifications as suggestions even when the row already has a known type.

**Acceptance.** Recorded partial amounts, reviewed zero activity, and missing records are distinguishable. A month with reviewed statements but outstanding unknown credits explains why it remains partial. Reimporting data that invalidates a coverage review updates the dashboard status.

### D8. Chart and report consistency

Use the same defined totals across the Dashboard and Monthly Report with explicit labels for reimbursement-inclusive income and net investments wherever those are displayed. Decide whether chart groupings should use net contributions or be labelled as gross statement activity. Document or surface historical category and source adjustments with an explicit reconciliation row where they do not map to headline contributors.

**Acceptance.** A user can explain and reconcile any difference between a headline and its chart. Expected vs actual remains a budget comparison. Separate dashboards and reports can display different formulas when the metric labels communicate the difference.

### D9. Ledger usability

Add signed amounts and explicit debit or credit labels, plus a filter for direction, account type, and review status. Keep filters and subtotal close to the table. Give users an action to reveal matching statement rows for a transfer or settlement. Retain selection and filters through the relevant edit flow, and add pagination with clear visible-row and filtered totals when the ledger grows.

**Acceptance.** The ledger remains usable on a narrow screen and with a keyboard. Bulk actions clearly state which rows will be affected. Filtered totals use the intended view’s sign and scope across all matching pages.

## Decisions for implementation

- **Correct the historical data first.** Approve D2 and review the five statement pairs. The user can then compare revised spending.
- **Explain dashboard numbers.** Approve D3 and D4 together. Add D5 to answer month-to-month questions directly.
- **Prevent new repayment errors.** Approve D6 and D7 for suggestions during import and targeted follow-up on partial months.
- **Polish the reporting surfaces.** Approve D8 and D9 as needed once the first metric drilldowns ship.

The initial scope assumes existing tracked accounts and the current reporting currency. Statement posting dates remain the reporting basis. Balance reconciliation, automatic pairing without review, support for many-to-many repayments, and investment performance calculations are outside the initial release.

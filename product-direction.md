# Finanx · Know the month, then go deeper

**Decision** — Make Finanx a personal monthly review that works even if you never finish categorizing. Once the accounts are set up, the normal routine is to drop in statements, resolve a few questions that move money between totals, and read what changed. If a month looks ordinary, you're done. If something looks odd, follow the number all the way to the statement.

Keep three headlines. **Earned** tells me what I made. **Spent** tells me what I personally consumed, net of corrections. **Invested** tells me what I put away into investments. Each can be useful at a different level of completeness. A bank statement can answer how much I invested even if I never import a fund statement.

The design test is whether I can stop at any point and come back in three months without reconstructing what I did.

## What I would fix first

I reviewed the current working tree, the original [brief](prompt.md), the [dashboard proposal](dashboard-prd.md), the Finanx project conversations and a read-only snapshot of the local ledger on 19 December 2026. These observations describe that snapshot. All corrections below require review.

| What I found | Product consequence |
| --- | --- |
| Of 460 expense debits, 236 have no category. | A queue that asks for every label puts half the spending history between me and the answer. Include every valid expense and show the unlabelled remainder. |
| Four manually categorized Investments debits totalling ₹55,836.23 still have type expense. Three are in November, totalling ₹47,836.23. | My explicit choice can appear to work while the dashboard says ₹0 invested. Fix the action before adding investment imports. |
| Six same-calendar-day bank debits match card payment credits by amount and have payment-like descriptions. The bank legs still count as spend. September adds ₹18,868 to the earlier October and November findings. | A real purchase and its later payment can both count. Look across accounts and month boundaries, even for rows already classified. |
| Ten unknown credits total ₹11,326.69. A separate ₹238 inflow is manually typed as expense and adds to spend. | Review contradictions as well as unknowns. A manual decision deserves protection and can still warrant a question. |
| October to November Earned fell ₹36,877.34. Recorded salary stayed ₹2,32,381. | Lead with the explanation. UPI credits counted as income fell ₹37,811.95, interest fell ₹1,814 and another credit added ₹2,748.61. Check the purpose of those credits before concluding earnings fell. |

**November is the acceptance case.** Start with recorded Spent of ₹3,33,734.64. If the three payment pairs are confirmed, subtract ₹50,726.50. If the three Investments debits are also confirmed as contributions, move ₹47,836.23 from Spent to Invested. The preview should land at **₹2,35,171.91 spent and ₹47,836.23 invested**. Earned stays put. This isolates two decisions, with no claim that the rest of November is complete. The user should be able to generate that preview inside Finanx.

## The product I would open

### 1. Month is home

Keep the previous calendar month in India as the default, even if empty. Keep Year and 5 years as ways to move through the same numbers. Any year opens its months, any month opens its detail, and selecting a value keeps the metric in focus. Show covered months beside longer totals, so two imported months never look like a whole year. Current month is available and marked in progress.

Use the width of a desktop monitor. Put the month picker and comparison selector on one line, three aligned numbers beneath, then two compact tables side by side. Stack them on narrow screens. Use tabular figures, clear debit and credit signs and readable text. A short status beside each figure beats fading the number. Changing a selector updates the view immediately.

| What changed | What needs attention |
| --- | --- |
| Salary unchanged. Other recorded income down ₹36,877.34. | Check the credits counted as income. |
| Recorded spending down ₹53,242.33. | Three possible card payments added ₹50,726.50 to November spend. |
| No contributions recorded yet. | Three expenses labelled Investments could move ₹47,836.23. |

These are examples from the uncorrected snapshot. Show recorded changes separately from proposed changes. Suppress a comparison if one side is missing. If coverage differs, name the missing sources before giving an interpretation. Offer a same-sources comparison with the omitted accounts listed. Never silently switch the basis.

Below that, show **where it went** by category with a Card / Other split, including Uncategorized. Let me switch grouping to merchant or account. Follow with unusual purchases and actual versus expected where I set a target. Keep charts secondary. A negative refund group must remain visible even if a pie chart cannot represent it.

### 2. Click the number to explain it

Open Transactions in metric mode, for example `/transactions?month=2026-11&metric=spent`. Keep a plain account ledger alongside it. The metric view answers why the number is what it is. The ledger answers what the bank said.

- Group Earned by salary, interest and other sources, Spent by category, Invested by destination with an unknown-destination group. Switch to account or merchant without changing the total.
- Show both months, signed difference and largest drivers first. Include groups that disappeared and an expandable remainder. Differences must add to the headline change down to the paisa.
- Each row shows original amount, signed impact, reason and receipt or manual source. For a ₹4,000 card purchase with a ₹2,000 personal share, show both figures. Reveal related zero-impact rows on demand.
- Edit inline, preview the change across metrics, undo it, and retain period, filters and position. Show the full total and filtered subtotal across all pages. A display name helps recognition while the original narration stays searchable.

### 3. Spend attention where it changes the answer

Use **Month · Transactions · Import · Review** as primary navigation. Put accounts, mappings, rules and categories under Settings with direct links from the relevant workflow. Keep the existing report URL and turn it into a printable view of Month once the calculations agree.

Review has two independent lists. **Affects totals** groups likely repayments, suspicious credits, type conflicts, possible duplicate imports and missing sources. Show the evidence, current treatment and proposed rupee change. Sort known impacts by absolute value, keeping missing statements visible separately because their impact is unknown. **Add detail** is optional. Keep the fast picker, skip/shuffle, related rows, renaming and bulk edits there. Never show a red badge for ordinary missing categories.

A single decision should save work next month. For recurring entries, offer “Apply to these 6 and remember for this account”. Preview matches and exceptions. Match a stable payee or reference plus direction and account, never a generic first token like UPI. Keep manual decisions above rules, rules above heuristics. Re-running suggestions must preserve edits. Remember rejected pairings until the evidence changes.

## How the numbers work

Use one flow type per transaction. Category, merchant, personal share and investment detail refine it. In the UI, **Mark as investment** sets the type and optionally a destination in one action. Show the impact before saving. Ordinary categories only change the breakdown. Retire ambiguous picker entries such as Investments and Transfers in favour of explicit actions. Never infer a historical correction from a category name alone.

| Evidence | Effect in the month |
| --- | --- |
| Salary, interest or confirmed other earnings | Add to Earned. A generic incoming UPI payment has no proven purpose. Show it as unresolved until a rule or decision explains it. |
| Purchase, including an unlabelled purchase | Add the personal share if entered, otherwise the full expense to Spent. Excluded rows contribute zero. |
| Refund or incoming split settlement | Linked incoming split settlements reduce Spent in the original expense month and inherit its category and card source. Preserve the posting date for cash activity. Unlinked repayments and merchant refunds reduce Spent when received. A settlement already accounted for through a personal share contributes zero. Outgoing split payments increase Spent if not already represented. |
| Reimbursement | Keep separate from Earned. Show separately in the monthly arithmetic. Never also treat it as a refund. |
| Card payment or own-account transfer | Both legs contribute zero. A clear single leg can be a transfer even before the other file arrives. Preserve both records. |
| SIP, lump sum or transfer into a broker | Add the external contribution once to Invested. Show withdrawals separately. Net invested equals contributions less withdrawals. Internal trades and reinvested proceeds add nothing. |
| Unknown purpose | Keep visible by direction and amount outside confirmed totals. Explain which totals may change. Never require a merchant or category to resolve the purpose. |

Keep existing classifications visible until reviewed. For new imports, ordinary purchase debits can count provisionally. Flag ambiguous money movements explicitly. A guess and a confirmed decision should look different.

**Where did the rest go?** Expand a line below the three figures showing Earned + reimbursements − Spent − net invested. Call it *unallocated for the month*. It can be negative. It does not measure bank balance, cash available, net worth or savings rate. Card timing and shared expenses alone can make those diverge. Defer “can I afford this?” until balances and upcoming obligations are available.

### Completeness belongs to each question

| Question | Required evidence | Optional detail |
| --- | --- | --- |
| Earned | Tracked receiving accounts and resolved potential earnings | Employer or income category |
| Spent | Spending accounts and cards, material payment and split conflicts resolved | Merchant, category, tags |
| Invested | Accounts used to fund investments and resolved contribution candidates | Broker file, folio, scheme, units, NAV |

Set account roles and first/last tracked months once, with sensible defaults for banks and cards. A newly opened card should never invalidate five years of history. Define the scope visibly, such as “tracked banks and cards”. Untracked cash stays outside it. Allow an explicit monthly cash adjustment.

Use **Missing** when there's no evidence, **Partial** for a recorded subtotal with gaps, **Reviewed** when expected sources are covered and relevant questions resolved. Show ₹0 as definitive only in the last state. An unresolved card credit can affect Spent without blocking Earned. Missing fund units affect none of the three. Show the reason and one action beside each partial number. New evidence reopens affected checks only.

## The maintenance model

**Import once, verify at a glance.** Keep multi-file upload, suggested account with override, multiple layouts per account, preview totals and receipts. Show exactly what will happen before confirmation, for example “112 read · 104 already present · 8 to add · 0 failed”. Separate debit and credit totals for the file and the additions. Group skipped rows by reason with samples and a direct mapping fix. Give a missing transaction a path back to the file, skipped rows and duplicate matches.

**Let annual statements audit monthly imports.** Compare against the ledger for the same account and explicit statement range. Report matched, new, ambiguous and ledger-only rows. Preserve repeated identical purchases by matching occurrences one for one. Changed descriptions need reference evidence or review. Never delete a ledger-only row. File coverage follows statement dates, while spending follows transaction dates. A December bill can include November purchases. A duplicate-only annual file can corroborate coverage without adding a transaction.

**Make review proportional to uncertainty.** Confirm clean source periods together after showing date gaps and failures. A first and last transaction cannot establish the statement boundaries. Ask for the range if unavailable. Keep explicit no-activity confirmation. Retain receipt evidence when later imports overlap.

**Remember recurring income categories.** After a user categorizes a credit, offer to remember it for future imports. Preview a category rule scoped to the account, credit direction and stable payee wording. An SBI dividend credit can retain the issuer and the bank's payment prefix while leaving out the changing reference. Show which rule matched in the import preview. When payee wording is ambiguous or prior decisions disagree, suggest a category for review. Preserve existing manual choices and allow the user to disable the rule.

**Build insight after trust.** Once three prior reviewed months exist, show median monthly personal spend as a starting baseline. Show actual spend alongside a typical figure excluding explicitly marked one-offs. Keep one-offs in every historical total. Give a category its own comparison only when enough of that category is labelled to be meaningful, otherwise show the unlabelled amount. Start with user-set expectations where available.

## Engineering shape

Keep Next.js, SQLite, Prisma and the existing parsers. Add a pure calculation and a few explicit relationships. Avoid a second ledger, a generic event framework or a background service.

1. **Evidence.** Keep the source description, date, amount, direction, account and import receipt. Preserve original values on corrections. A duplicate observation can point to an existing transaction. A payment pair connects two distinct transactions. A fund allocation enriches a contribution. These three operations have different counting rules.
2. **Decisions.** Keep Transaction as the working record. Separate the origin of a type decision from category confidence. Extend rules with an optional type action distinct from the current type filter. Use the same validated edit path for picker, bulk, rule and detail actions. Store previous values for reversible batch changes.
3. **Contributions.** Add a pure function in `src/lib/finance` over the existing SummaryInput. Emit source kind and ID, period, metric, signed integer paise, reason and grouping keys. Convert Decimal exactly at the boundary. Sum the same rows for Month, comparison, charts, report and drilldown. Compute on demand. Keep zero-impact explanations available separately.
4. **Coverage.** Derive required sources by metric and period from account roles and tracking dates. Combine receipt evidence, existing MonthImportReview records and relevant conflicts. Keep grouping completeness separate. Use period boundaries so salary cycles can be added without rewriting transactions.
5. **Scale when measured.** Page transaction details, aggregate across the full filter, and avoid loading descriptions and full relations for five-year totals. Profile the history view on five years of synthetic data before adding caches. Keep a local backup and test restore before migrating personal history.

April already has summary, source and category adjustments. Only summary adjustments feed headlines alongside genuine transactions and shared adjustments. Preserve source and category records as breakdowns with a visible reconciliation difference. When real imports replace a summary, preview the overlap and explicitly supersede the covered amount. Never silently stack both or discard the old evidence.

For repayment links, start with a unique bank debit and card credit, equal amount, payment wording and a nearby calendar date across month boundaries. Use references when present. Confirm both types and the one-to-one link atomically. Allow unlink and restore. Equal amounts alone, conflicting candidates, partial and combined payments stay manual.

For investments, wait for a real broker or fund export before designing holdings. A ₹10,000 bank debit can later have two allocations of ₹6,000 and ₹4,000. The bank date and ₹10,000 remain the contribution. The second source may supply units and a later allotment date. Unmatched fund activity stays pending until identified as external funding or internal activity. Never count a broker deposit and its subsequent purchase twice.

## Choices worth making

My defaults are in bold. Each is reversible without changing the statement ledger.

| Decision | Default | When I would choose the alternative |
| --- | --- | --- |
| How much to review | **Resolve money movements, leave labels optional** | Use a full category pass only for months where detailed budgeting matters. |
| Ambiguous credits | **Show separately until explained** | Include a provisional estimate alongside Earned if seeing the upper bound is useful. |
| Investment boundary | **Money sent to invest** | Track purchases separately if idle broker cash becomes important. Keep historical funding comparable. |
| Split timing | **Reduce the original expense month for linked repayments** | Keep the credit on its actual bank date. A recorded personal share takes precedence. |
| Period | **Calendar month** | Add a salary-cycle toggle if pay dates routinely distort comparisons. |
| Automation | **Preview new rules, then auto-apply narrow approved ones** | Keep all type changes manual for mixed-use counterparties. |

## Build order and release tests

| Slice | Deliverable | Done when |
| --- | --- | --- |
| 1 · Trust one month | Shared contributions, clickable figures, explicit type actions and a reversible conflict preview. Align report labels now. | Reproduce the November example on fixtures, undo it, and reconcile every view to the paisa. April summary-only data still works. No historical edits on upgrade. |
| 2 · Explain a change | Prior-month drivers, per-metric coverage and targeted review. | Explain the October salary question in one click. A missing card does not hide salary. A reviewed bank-only SIP needs no fund file. |
| 3 · Make next month easier | Confirmable repayment links, scoped rules, remembered income categories, batch coverage and annual reconciliation. | Import in either order, repeat the same files and add an annual file. An approved income rule survives changing bank references and matches only its intended account, direction and payee. No duplicate effects, lost identical purchases, repeated questions or overwritten decisions. |
| 4 · Make it useful over time | Typical spend, one-offs, expected versus actual and optional investment enrichment. | Identify a large spike without distorting history. Adding fund details changes no headline. |

**Success target** — After setup, time three monthly reviews. Aim for under five minutes of active work per ordinary month after collecting files, zero mandatory category edits and no repeat decisions for already recognized patterns. Record what still required thought. If collecting files dominates, automate collection next. If explaining a number dominates, improve the evidence and rules first.

## Implementation review · starting points

| Current path | Change to make |
| --- | --- |
| [Quick actions](src/app/actions.ts) and [rule matching](src/lib/finance/categorization.ts) | The picker writes category and manual confidence. A rule's transaction type currently restricts matches. Add an explicit type action and test that a category decision cannot suppress a type conflict. |
| [Normalization](src/lib/finance/normalize.ts) and [queue](src/lib/finance/categorization-queue.ts) | Unrecognized bank inflows fall through to income. The queue omits income, unknowns and manual decisions. Build the totals review independently of the category queue. |
| [Dashboard](src/lib/finance/dashboard.ts) and [reporting](src/lib/finance/reporting.ts) | Dashboard subtracts reimbursements and recomputes gross investments. Reporting includes reimbursements and nets withdrawals. Derive both presentations from named contributions. Validate direction before counting a refund or expense. |
| [Coverage](src/lib/finance/import-coverage.ts) | The current investment check requires at least one active investment account, and dashboard review also requires all cash checks and known types. Replace these gates with the evidence table above. |
| [Import](src/lib/finance/import.ts) and [schema](prisma/schema.prisma) | Keep occurrence-aware duplicate matching and the existing split settlement relation. Add payment links separately. Persist the evidence behind cross-format matches. |
| [Queries](src/lib/finance/queries.ts) | The ledger fetches the full filtered result with related records. Split totals from paged rows as the metric view lands. |

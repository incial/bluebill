# Backend and database audit

Scope: every query, calculation and data rule in this application, plus the logic inherited from the earlier prototype
(`bluebill/`, a single-file frontend with a snapshot-based Node/SQLite backend), which was read for defects before being
replaced. Every finding below has a regression test.

## 1. Defects found and fixed

| # | Where | Problem | Impact | Fix | Test |
|---|---|---|---|---|---|
| 1 | Prototype money maths | Amounts were floating-point rupees; GST was `subtotal × rate / 100` with no rounding | Totals with fractions of a paisa; the same invoice could total differently on two screens | Integer paise, BigInt multiplication, half-up rounding in one function (`lib/invoice-math.ts`) used by the API, the writes and the form | `invoice-math` (incl. 500 random invoices: `total = subtotal + tax`, lines sum to subtotal) |
| 2 | Prototype CGST/SGST | Each was `tax / 2` | A half-paisa on odd tax amounts: CGST + SGST ≠ tax | `cgst = ⌊tax/2⌋`, `sgst = tax − cgst`; slab totals use the same split in SQL | `splitGst` for every tax 0–2000; `analytics` slab test (odd paisa goes to SGST) |
| 3 | Prototype amount in words | Used `Math.floor`, so paise vanished ("Rupees Fifty only" for ₹50.99) | Wrong figure printed on invoices | Words include paise | `number-words` cases |
| 4 | Prototype dates | "Today" was hard-coded to 18 Aug 2026; month bars built from `new Date(2026, 7 − i, 1)` | Overdue, "this month" and charts wrong for every real day | Today is the IST calendar day, injected into every query; months generated in SQL | `dates` (IST boundary at 18:30 UTC), dashboard year-rollover test |
| 5 | Prototype recurring | `setUTCMonth` overflowed (31 Jan + 1 month = 3 Mar); weekly used a "0.25 month" hack | Wrong invoice dates for month-end schedules | Clamped month addition; weekly is exactly 7 days | `addMonths`, `nextOccurrence`, recurring service tests |
| 6 | Prototype GST and reports | Drafts counted as taxable, invoiced and outstanding | GST payable and outstanding overstated | Drafts excluded everywhere; definitions written down (section 3) | Ledger-based analytics tests (invoice F is a draft) |
| 7 | Prototype CSV | Customer names went straight into CSV | Formula injection (`=HYPERLINK(...)`) when opened in a spreadsheet | Cells starting `= + - @` are neutralised | `csv` and report-export tests |
| 8 | Prototype backend | Every save rewrote the whole account (one statement per invoice, items, customers); last writer won silently | O(n) writes per keystroke-sized change; lost updates | Per-entity endpoints; invoice and items written in one multi-row statement | N+1 / statement-count tests |
| 9 | Prototype pay page | Showed the *viewer's* payment settings, not the seller's | Cross-account data on a public page | Seller is joined server-side from the invoice's owner | public-link tests |
| 10 | This build, caught by `tsc` | The list query selected `COUNT(*) OVER () AS total` next to the invoice's money `total` | Every list row would have shown the row count as its amount | Renamed to `totalCount` everywhere | invoice list shows the real total |
| 11 | This build, found when seeding | The embedded database failed to start when its parent folder did not exist (the default `./data/pglite` on a fresh checkout) | First run crashes | Folder created before opening | "creates its folder, migrates, and keeps data across restarts" |
| 12 | This build, found in the browser | "Save this customer" created a duplicate customer for every invoice (leaderboard listed the same customer twice) | Duplicated customers, split totals | Saving a customer reuses an existing one with the same name (case/whitespace-insensitive) | "saving the same customer name again reuses the record" |

Also corrected before shipping: month filters written as `to_char(date) = '2026-10'` cannot use an index; they are range predicates now.

## 2. Query inventory (no N+1, no duplicate work)

Counted by a wrapper around the database in `tests/perf`; the counts do not change with the amount of data.

| Screen / endpoint | Queries | Notes |
|---|---|---|
| Invoice list (5 rows or 100) | 1 | Filter, search, sort, page and exact total (window count) in one statement |
| Invoice detail (1 item or 60) | 1 | Items aggregated with `jsonb_agg`, not one query per item |
| Create invoice (1 item or 60) | same | Items inserted with one multi-row `INSERT` |
| Dashboard | 4 | Headline figures in **one** pass with `FILTER`; zero-filled 6-month series via `generate_series`; recent; recurring |
| GST & P&L | 5 | Slabs, expense totals, categories, top items, filing status |
| Report | 3 | Range lookup (for "all time"), summary, paged rows |
| Customer leaderboard / account leaderboard | 1 / 1 | `RANK()` window function; ties share a rank; stable tie-break |
| Customers page (with billed/outstanding per customer) | 1 | `LEFT JOIN LATERAL` on the page's rows only |
| Admin accounts page (100 accounts with invoice totals) | 1 | The page of users is chosen first, then only those users' invoices are aggregated |
| Public payment page | 2 | Invoice with items, seller profile |

Aggregation, sorting, filtering and pagination happen in SQL. The browser receives finished numbers; it sums nothing.

## 3. Accounting definitions (written down so reports agree)

- **Overdue**: sent and `due_date < today` (due *today* is still pending). **Pending**: sent and due today or later.
- **Invoiced / GST charged / Outstanding (reports)**: non-draft invoices *issued* in the period; outstanding = those still unpaid.
- **Collected**: invoices *paid* in the period, whenever they were issued (cash basis).
- **Output GST (GST page)**: non-draft invoices issued in the month, by slab. **Input tax credit**: GST on expenses dated in the month. **Payable** = max(0, output − credit).
- **Revenue** = taxable value; **expenses** are recorded before GST (GST goes to credit); **margin** is 0 when there is no revenue.
- Range ends are inclusive. "Weekly" is today and the six days before it.

## 4. Plans on 30,000 invoices (150 accounts × 200)

`EXPLAIN` is asserted in `tests/perf`: newest-first list → `invoices_user_issue_idx`; overdue → `invoices_user_status_due`;
monthly income → `invoices_user_paid_idx` (partial); invoice by number → `invoices_user_number_key`; payment link →
`invoices_public_token_key`; customers → `customers_user_name_idx`; account-scoped aggregates never sequentially scan `invoices`.
Timings on embedded Postgres (WASM, slower than native): every heavy page query ran in single-digit milliseconds, the whole-product
leaderboard in about 12 ms.

## 5. Not covered / residual risk

- Real Google sign-in needs your Client ID; the verifier is tested with real RSA signatures but not against Google's live keys.
- In-memory rate limiting protects a single process only.
- Concurrency tests on the embedded database run serially (it has one connection); the row-lock logic
  (`FOR UPDATE`, counter `UPDATE … RETURNING`) is written for, but was not load-tested on, a multi-connection PostgreSQL.
- Composite `ON DELETE SET NULL (customer_id)` needs PostgreSQL 15 or newer.

import type { Queryable } from '../db/types';
import { queryOne } from '../db/types';
import type { DashboardData, ExpenseCategory, GstSlab } from '@/types/domain';

type Summary = Pick<DashboardData, 'overdueAmount' | 'overdueCount' | 'outstandingAmount' | 'pendingCount' | 'paidCount' | 'draftCount' | 'collectedThisMonth' | 'avgDaysToPay'>;

/** Every dashboard headline number in a single pass over the account's invoices. */
export const dashboardSummary = (q: Queryable, userId: number, today: string, monthStart: string, monthEnd: string) =>
  queryOne<Summary>(
    q,
    `SELECT
       COALESCE(SUM(total) FILTER (WHERE status = 'sent' AND due_date < $2::date), 0)                  AS "overdueAmount",
       COUNT(*)            FILTER (WHERE status = 'sent' AND due_date < $2::date)                      AS "overdueCount",
       COALESCE(SUM(total) FILTER (WHERE status = 'sent'), 0)                                          AS "outstandingAmount",
       COUNT(*)            FILTER (WHERE status = 'sent' AND due_date >= $2::date)                     AS "pendingCount",
       COUNT(*)            FILTER (WHERE status = 'paid')                                              AS "paidCount",
       COUNT(*)            FILTER (WHERE status = 'draft')                                             AS "draftCount",
       COALESCE(SUM(total) FILTER (WHERE status = 'paid' AND paid_on BETWEEN $3::date AND $4::date), 0) AS "collectedThisMonth",
       ROUND(AVG(paid_on - issue_date) FILTER (WHERE status = 'paid'))::int                            AS "avgDaysToPay"
     FROM invoices WHERE user_id = $1`,
    [userId, today, monthStart, monthEnd],
  );

/** Collected income per month for the six months ending at `today`'s month, empty months included (generate_series). */
export const monthlyIncome = (q: Queryable, userId: number, today: string) =>
  q.query<{ month: string; amount: number }>(
    `WITH months AS (
       SELECT gs::date AS start
       FROM generate_series(date_trunc('month', $2::date)::date - interval '5 months', date_trunc('month', $2::date)::date, interval '1 month') gs
     )
     SELECT to_char(m.start, 'YYYY-MM') AS month, COALESCE(SUM(i.total), 0) AS amount
     FROM months m
     LEFT JOIN invoices i ON i.user_id = $1 AND i.status = 'paid'
                         AND i.paid_on >= m.start AND i.paid_on < (m.start + interval '1 month')::date
     GROUP BY m.start ORDER BY m.start`,
    [userId, today],
  );

export const upcomingRecurring = (q: Queryable, userId: number, today: string, days: number) =>
  q.query<DashboardData['upcomingRecurring'][number]>(
    `SELECT id, number, cust_name AS "customerName", recur_next AS "nextDate", total
     FROM invoices
     WHERE user_id = $1 AND recur_every IS NOT NULL AND recur_next <= $2::date + $3::int
     ORDER BY recur_next, id LIMIT 10`,
    [userId, today, days],
  );

/* ----- GST & profit and loss ------------------------------------------------------------------ */

/**
 * Output tax by rate slab for invoices issued in the month (drafts are not liabilities). CGST/SGST are summed per
 * invoice (integer halves), which is how each invoice is printed, so the totals reconcile to the paisa.
 */
export const gstSlabs = (q: Queryable, userId: number, from: string, to: string) =>
  q.query<GstSlab>(
    `SELECT tax_bp AS "taxBp", COUNT(*) AS "invoiceCount", SUM(subtotal) AS taxable,
            SUM(tax_amount / 2) AS cgst, SUM(tax_amount - tax_amount / 2) AS sgst, SUM(tax_amount) AS tax
     FROM invoices
     WHERE user_id = $1 AND status <> 'draft' AND issue_date BETWEEN $2::date AND $3::date
     GROUP BY tax_bp ORDER BY tax_bp`,
    [userId, from, to],
  );

export const expenseTotals = (q: Queryable, userId: number, from: string, to: string) =>
  queryOne<{ expenses: number; inputTaxCredit: number }>(
    q,
    `SELECT COALESCE(SUM(amount), 0) AS expenses, COALESCE(SUM(gst), 0) AS "inputTaxCredit"
     FROM expenses WHERE user_id = $1 AND expense_date BETWEEN $2::date AND $3::date`,
    [userId, from, to],
  );

export const expensesByCategory = (q: Queryable, userId: number, from: string, to: string) =>
  q.query<{ category: ExpenseCategory; amount: number }>(
    `SELECT category, SUM(amount) AS amount FROM expenses
     WHERE user_id = $1 AND expense_date BETWEEN $2::date AND $3::date
     GROUP BY category ORDER BY amount DESC, category`,
    [userId, from, to],
  );

/** Best-selling items by value for the month; the share is computed against the same month's taxable revenue. */
export const topItems = (q: Queryable, userId: number, from: string, to: string, limit: number) =>
  q.query<{ name: string; qty: number; value: number }>(
    `SELECT (array_agg(it.name ORDER BY it.id))[1] AS name, SUM(it.qty) AS qty, SUM(it.amount) AS value
     FROM invoice_items it JOIN invoices i ON i.id = it.invoice_id
     WHERE i.user_id = $1 AND i.status <> 'draft' AND i.issue_date BETWEEN $2::date AND $3::date
     GROUP BY lower(btrim(it.name)) ORDER BY value DESC, lower(btrim(it.name)) LIMIT $4`,
    [userId, from, to, limit],
  );

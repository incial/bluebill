import type { Queryable } from '../db/types';
import { queryOne } from '../db/types';
import type { DisplayStatus, ReportRow } from '@/types/domain';
import { pageOffset } from './sql';

export interface ReportSummary {
  invoicedCount: number;
  invoiced: number;
  collected: number;
  outstanding: number;
  gst: number;
}

/**
 * Summary of a period, accounting basis spelled out:
 *  - invoiced / gst / outstanding: non-draft invoices ISSUED inside the period
 *  - collected: invoices PAID inside the period (cash basis, regardless of when they were issued)
 * Both ends of the range are inclusive.
 */
export const reportSummary = (q: Queryable, userId: number, from: string, to: string) =>
  queryOne<ReportSummary>(
    q,
    `SELECT
       COUNT(*)            FILTER (WHERE status <> 'draft' AND issue_date BETWEEN $2::date AND $3::date)  AS "invoicedCount",
       COALESCE(SUM(total) FILTER (WHERE status <> 'draft' AND issue_date BETWEEN $2::date AND $3::date), 0) AS invoiced,
       COALESCE(SUM(total) FILTER (WHERE status = 'paid' AND paid_on BETWEEN $2::date AND $3::date), 0)     AS collected,
       COALESCE(SUM(total) FILTER (WHERE status = 'sent' AND issue_date BETWEEN $2::date AND $3::date), 0)  AS outstanding,
       COALESCE(SUM(tax_amount) FILTER (WHERE status <> 'draft' AND issue_date BETWEEN $2::date AND $3::date), 0) AS gst
     FROM invoices
     WHERE user_id = $1 AND ((issue_date BETWEEN $2::date AND $3::date) OR (paid_on BETWEEN $2::date AND $3::date))`,
    [userId, from, to],
  );

const ROW_SELECT = `
  i.number, i.cust_name AS "customerName", i.issue_date AS "issueDate", i.due_date AS "dueDate", i.paid_on AS "paidOn",
  i.subtotal, i.tax_amount AS "taxAmount", i.total,
  CASE WHEN i.status = 'sent' AND i.due_date < $4::date THEN 'overdue' WHEN i.status = 'sent' THEN 'pending' ELSE i.status END AS status`;

export async function reportRows(
  q: Queryable,
  userId: number,
  from: string,
  to: string,
  today: string,
  paging: { page: number; pageSize: number } | null,
): Promise<{ rows: ReportRow[]; total: number }> {
  const rows = await q.query<ReportRow & { totalCount: number; status: DisplayStatus }>(
    `SELECT ${ROW_SELECT}, COUNT(*) OVER () AS "totalCount"
     FROM invoices i
     WHERE i.user_id = $1 AND i.status <> 'draft' AND i.issue_date BETWEEN $2::date AND $3::date
     ORDER BY i.issue_date, i.id
     ${paging ? 'LIMIT $5 OFFSET $6' : ''}`,
    paging ? [userId, from, to, today, paging.pageSize, pageOffset(paging.page, paging.pageSize)] : [userId, from, to, today],
  );
  return { rows: rows.map(({ totalCount: _count, ...row }) => row), total: rows[0]?.totalCount ?? 0 };
}

/** Earliest issue date, used to resolve the "all time" preset without scanning in the application. */
export async function earliestIssueDate(q: Queryable, userId: number): Promise<string | null> {
  const row = await queryOne<{ first: string | null }>(q, 'SELECT MIN(issue_date) AS first FROM invoices WHERE user_id = $1', [userId]);
  return row.first;
}

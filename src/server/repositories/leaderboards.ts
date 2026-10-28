import type { Queryable } from '../db/types';
import type { AccountLeader, CustomerLeader } from '@/types/domain';

/**
 * Customers ranked for one account. RANK() gives tied customers the same rank; the secondary sort makes
 * the order stable. "fastest" needs at least two paid invoices so one lucky payment cannot top the board.
 */
export function customerLeaderboard(q: Queryable, userId: number, metric: 'collected' | 'billed' | 'fastest', from: string, to: string, limit: number) {
  const orderBy = metric === 'fastest' ? '"avgDaysToPay" ASC, collected DESC' : metric === 'billed' ? 'billed DESC, collected DESC' : 'collected DESC, billed DESC';
  const rank = metric === 'fastest' ? '"avgDaysToPay" ASC' : metric === 'billed' ? 'billed DESC' : 'collected DESC';
  return q.query<CustomerLeader>(
    `SELECT RANK() OVER (ORDER BY ${rank}) AS rank, "customerId", name, "invoiceCount", billed, collected, "avgDaysToPay"
     FROM (
       SELECT c.id AS "customerId", c.name,
              COUNT(*) FILTER (WHERE i.status <> 'draft' AND i.issue_date BETWEEN $2::date AND $3::date) AS "invoiceCount",
              COALESCE(SUM(i.total) FILTER (WHERE i.status <> 'draft' AND i.issue_date BETWEEN $2::date AND $3::date), 0) AS billed,
              COALESCE(SUM(i.total) FILTER (WHERE i.status = 'paid' AND i.paid_on BETWEEN $2::date AND $3::date), 0) AS collected,
              ROUND(AVG(i.paid_on - i.issue_date) FILTER (WHERE i.status = 'paid' AND i.paid_on BETWEEN $2::date AND $3::date))::int AS "avgDaysToPay",
              COUNT(*) FILTER (WHERE i.status = 'paid' AND i.paid_on BETWEEN $2::date AND $3::date) AS paid_count
       FROM customers c
       JOIN invoices i ON i.customer_id = c.id AND i.user_id = c.user_id
       WHERE c.user_id = $1
       GROUP BY c.id, c.name
     ) t
     WHERE ${metric === 'fastest' ? 'paid_count >= 2' : metric === 'billed' ? 'billed > 0' : 'collected > 0'}
     ORDER BY ${orderBy}, "customerId"
     LIMIT $4`,
    [userId, from, to, limit],
  );
}

/** Accounts ranked across the whole product (admin only). */
export function accountLeaderboard(q: Queryable, metric: 'collected' | 'billed', from: string, to: string, limit: number) {
  const rank = metric === 'billed' ? 'billed DESC' : 'collected DESC';
  return q.query<AccountLeader>(
    `SELECT RANK() OVER (ORDER BY ${rank}) AS rank, u.id AS "userId", u.name, u.email, COALESCE(b.name, '') AS business,
            t."invoiceCount", t.billed, t.collected
     FROM (
       SELECT user_id,
              COUNT(*) FILTER (WHERE status <> 'draft' AND issue_date BETWEEN $1::date AND $2::date) AS "invoiceCount",
              COALESCE(SUM(total) FILTER (WHERE status <> 'draft' AND issue_date BETWEEN $1::date AND $2::date), 0) AS billed,
              COALESCE(SUM(total) FILTER (WHERE status = 'paid' AND paid_on BETWEEN $1::date AND $2::date), 0) AS collected
       FROM invoices
       WHERE (issue_date BETWEEN $1::date AND $2::date) OR (paid_on BETWEEN $1::date AND $2::date)
       GROUP BY user_id
     ) t
     JOIN users u ON u.id = t.user_id
     LEFT JOIN businesses b ON b.user_id = u.id
     WHERE ${metric === 'billed' ? 't.billed > 0' : 't.collected > 0'}
     ORDER BY ${rank}, u.id
     LIMIT $3`,
    [from, to, limit],
  );
}

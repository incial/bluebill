import type { Queryable } from '../db/types';
import { queryMaybe, queryOne } from '../db/types';
import type { AccountStatus, AdminStats, AdminUserRow, Role, SessionUser } from '@/types/domain';
import { likePattern, pageOffset } from './sql';

const USER_COLUMNS = `u.id, u.email, u.name, u.picture, u.role, u.status`;

export const findUserBySub = (q: Queryable, sub: string) =>
  queryMaybe<SessionUser>(q, `SELECT ${USER_COLUMNS} FROM users u WHERE u.google_sub = $1`, [sub]);

export const findUserById = (q: Queryable, id: number) =>
  queryMaybe<SessionUser>(q, `SELECT ${USER_COLUMNS} FROM users u WHERE u.id = $1`, [id]);

export const emailTaken = async (q: Queryable, email: string) =>
  (await queryMaybe(q, 'SELECT 1 AS x FROM users WHERE email = $1', [email])) !== undefined;

export async function insertUser(q: Queryable, u: { sub: string; email: string; name: string; picture: string; role: Role }): Promise<SessionUser> {
  const user = await queryOne<SessionUser>(
    q,
    `INSERT INTO users (google_sub, email, name, picture, role, last_login_at) VALUES ($1, $2, $3, $4, $5, now())
     RETURNING id, email, name, picture, role, status`,
    [u.sub, u.email, u.name, u.picture, u.role],
  );
  await q.query('INSERT INTO businesses (user_id, email) VALUES ($1, $2)', [user.id, u.email]);
  return user;
}

export const touchLogin = (q: Queryable, id: number, u: { email: string; name: string; picture: string; role: Role }) =>
  queryOne<SessionUser>(
    q,
    `UPDATE users SET email = $2, name = COALESCE(NULLIF($3, ''), name), picture = COALESCE(NULLIF($4, ''), picture), role = $5, last_login_at = now()
     WHERE id = $1 RETURNING id, email, name, picture, role, status`,
    [id, u.email, u.name, u.picture, u.role],
  );

export const setRoleAndStatus = (q: Queryable, id: number, role: Role, status: AccountStatus) =>
  q.query('UPDATE users SET role = $2, status = $3 WHERE id = $1', [id, role, status]);

/* ----- admin ---------------------------------------------------------------------------------- */

export async function adminStats(q: Queryable): Promise<AdminStats> {
  const row = await queryOne<AdminStats>(
    q,
    `SELECT
       (SELECT COUNT(*) FROM users) AS "totalUsers",
       (SELECT COUNT(*) FROM users WHERE last_login_at >= now() - interval '30 days') AS "active30d",
       (SELECT COUNT(*) FROM users WHERE created_at >= now() - interval '7 days') AS "new7d",
       (SELECT COUNT(*) FROM users WHERE status = 'suspended') AS "suspended",
       (SELECT COUNT(*) FROM invoices WHERE status <> 'draft') AS "totalInvoices",
       COALESCE((SELECT SUM(total) FROM invoices WHERE status = 'paid'), 0) AS "totalCollected",
       COALESCE((SELECT SUM(total) FROM invoices WHERE status = 'sent'), 0) AS "totalOutstanding"`,
  );
  return row;
}

const USER_ORDER = {
  joined: 'u.created_at DESC, u.id DESC',
  lastLogin: 'u.last_login_at DESC NULLS LAST, u.id DESC',
  name: 'lower(u.name) ASC, u.id ASC',
} as const;

/**
 * One page of accounts with their invoice totals. The page of users is chosen first (index-friendly,
 * LIMIT applied), and only those users' invoices are aggregated, so cost does not grow with the whole
 * invoices table. There is exactly one query regardless of page size.
 */
export async function listUsersPage(
  q: Queryable,
  opts: { search?: string | undefined; sort: keyof typeof USER_ORDER; page: number; pageSize: number },
): Promise<{ rows: AdminUserRow[]; total: number }> {
  const pattern = opts.search ? likePattern(opts.search) : null;
  const rows = await q.query<AdminUserRow & { totalCount: number }>(
    `WITH page AS (
       SELECT u.id, u.email, u.name, u.role, u.status, u.created_at, u.last_login_at,
              ROW_NUMBER() OVER (ORDER BY ${USER_ORDER[opts.sort]}) AS rn,
              COUNT(*) OVER () AS "totalCount"
       FROM users u
       WHERE $1::text IS NULL OR u.email ILIKE $1 OR u.name ILIKE $1
          OR EXISTS (SELECT 1 FROM businesses b WHERE b.user_id = u.id AND b.name ILIKE $1)
       ORDER BY ${USER_ORDER[opts.sort]}
       LIMIT $2 OFFSET $3
     )
     SELECT p.id, p.email, p.name, p.role, p.status, p.created_at AS "createdAt", p.last_login_at AS "lastLoginAt",
            COALESCE(b.name, '') AS business,
            COALESCE(a.invoice_count, 0) AS "invoiceCount", COALESCE(c.customer_count, 0) AS "customerCount",
            COALESCE(a.collected, 0) AS collected, COALESCE(a.outstanding, 0) AS outstanding, p."totalCount"
     FROM page p
     LEFT JOIN businesses b ON b.user_id = p.id
     LEFT JOIN LATERAL (
       SELECT COUNT(*) FILTER (WHERE i.status <> 'draft') AS invoice_count,
              SUM(i.total) FILTER (WHERE i.status = 'paid') AS collected,
              SUM(i.total) FILTER (WHERE i.status = 'sent') AS outstanding
       FROM invoices i WHERE i.user_id = p.id
     ) a ON true
     LEFT JOIN LATERAL (SELECT COUNT(*) AS customer_count FROM customers cu WHERE cu.user_id = p.id) c ON true
     ORDER BY p.rn`,
    [pattern, opts.pageSize, pageOffset(opts.page, opts.pageSize)],
  );
  return { rows: rows.map(({ totalCount: _count, ...row }) => row), total: rows[0]?.totalCount ?? 0 };
}

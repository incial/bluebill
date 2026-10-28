import type { Queryable } from '../db/types';
import { queryMaybe, queryOne } from '../db/types';
import type { Customer, CustomerWithTotals } from '@/types/domain';
import type { CustomerBody } from '../validation/schemas';
import { likePattern, pageOffset } from './sql';

const COLUMNS = 'c.id, c.name, c.contact, c.email, c.phone, c.address, c.gstin';

export const getCustomer = (q: Queryable, userId: number, id: number) =>
  queryMaybe<Customer>(q, `SELECT ${COLUMNS} FROM customers c WHERE c.user_id = $1 AND c.id = $2`, [userId, id]);

/** Case-insensitive, whitespace-trimmed match on the name, so "Acme Traders" and " acme traders" are one customer. */
export const findCustomerByName = (q: Queryable, userId: number, name: string) =>
  queryMaybe<Customer>(q, `SELECT ${COLUMNS} FROM customers c WHERE c.user_id = $1 AND lower(c.name) = lower(btrim($2)) ORDER BY c.id LIMIT 1`, [userId, name]);

export const insertCustomer = (q: Queryable, userId: number, c: CustomerBody) =>
  queryOne<Customer>(
    q,
    `INSERT INTO customers (user_id, name, contact, email, phone, address, gstin) VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id, name, contact, email, phone, address, gstin`,
    [userId, c.name, c.contact, c.email, c.phone, c.address, c.gstin],
  );

export const updateCustomer = (q: Queryable, userId: number, id: number, c: CustomerBody) =>
  queryMaybe<Customer>(
    q,
    `UPDATE customers SET name = $3, contact = $4, email = $5, phone = $6, address = $7, gstin = $8
     WHERE user_id = $1 AND id = $2 RETURNING id, name, contact, email, phone, address, gstin`,
    [userId, id, c.name, c.contact, c.email, c.phone, c.address, c.gstin],
  );

/** Deletes only when no invoice uses the customer. Returns whether a row was removed. */
export async function deleteUnusedCustomer(q: Queryable, userId: number, id: number): Promise<boolean> {
  const rows = await q.query(
    `DELETE FROM customers c WHERE c.user_id = $1 AND c.id = $2
       AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.customer_id = c.id) RETURNING c.id`,
    [userId, id],
  );
  return rows.length > 0;
}

/** One query for a page of customers together with what they have been billed (no per-row lookups). */
export async function listCustomers(
  q: Queryable,
  userId: number,
  opts: { search?: string | undefined; page: number; pageSize: number },
): Promise<{ rows: CustomerWithTotals[]; total: number }> {
  const pattern = opts.search ? likePattern(opts.search) : null;
  const rows = await q.query<CustomerWithTotals & { totalCount: number }>(
    `SELECT ${COLUMNS},
            COALESCE(t.invoice_count, 0) AS "invoiceCount", COALESCE(t.billed, 0) AS billed, COALESCE(t.outstanding, 0) AS outstanding,
            COUNT(*) OVER () AS "totalCount"
     FROM customers c
     LEFT JOIN LATERAL (
       SELECT COUNT(*) FILTER (WHERE i.status <> 'draft') AS invoice_count,
              SUM(i.total) FILTER (WHERE i.status <> 'draft') AS billed,
              SUM(i.total) FILTER (WHERE i.status = 'sent') AS outstanding
       FROM invoices i WHERE i.customer_id = c.id
     ) t ON true
     WHERE c.user_id = $1 AND ($2::text IS NULL OR c.name ILIKE $2 OR c.contact ILIKE $2 OR c.email ILIKE $2)
     ORDER BY lower(c.name), c.id
     LIMIT $3 OFFSET $4`,
    [userId, pattern, opts.pageSize, pageOffset(opts.page, opts.pageSize)],
  );
  return { rows: rows.map(({ totalCount: _count, ...row }) => row), total: rows[0]?.totalCount ?? 0 };
}

/** For pickers: every customer's id and name, nothing else. */
export const listCustomerOptions = (q: Queryable, userId: number) =>
  q.query<{ id: number; name: string }>('SELECT id, name FROM customers WHERE user_id = $1 ORDER BY lower(name), id LIMIT 1000', [userId]);

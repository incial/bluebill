import type { Queryable, SqlParam } from '../db/types';
import { queryMaybe, queryOne } from '../db/types';
import type { InvoiceDetail, InvoiceItem, InvoiceListRow, InvoiceStatus, Recurrence } from '@/types/domain';
import type { CalculatedLine } from '@/lib/invoice-math';
import { splitGst } from '@/lib/invoice-math';
import { likePattern, pageOffset, Params } from './sql';

/** A sent invoice is "overdue" once its due date is strictly before today, otherwise "pending". */
const DISPLAY_STATUS = (today: string) => `CASE
  WHEN i.status = 'sent' AND i.due_date < ${today}::date THEN 'overdue'
  WHEN i.status = 'sent' THEN 'pending'
  ELSE i.status END`;

export interface InvoiceListFilter {
  status?: 'draft' | 'pending' | 'overdue' | 'paid' | undefined;
  q?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
  customerId?: number | undefined;
  page: number;
  pageSize: number;
}

/** Filters, sorting and paging all happen in SQL; the total comes from the same query via a window count. */
export async function listInvoices(q: Queryable, userId: number, today: string, f: InvoiceListFilter): Promise<{ rows: InvoiceListRow[]; total: number }> {
  const p = new Params();
  const user = p.add(userId);
  const todayP = p.add(today);
  const where = [`i.user_id = ${user}`];
  if (f.status === 'draft' || f.status === 'paid') where.push(`i.status = ${p.add(f.status)}`);
  if (f.status === 'overdue') where.push(`i.status = 'sent' AND i.due_date < ${todayP}::date`);
  if (f.status === 'pending') where.push(`i.status = 'sent' AND i.due_date >= ${todayP}::date`);
  if (f.q) {
    const like = p.add(likePattern(f.q));
    where.push(`(i.number ILIKE ${like} OR i.cust_name ILIKE ${like})`);
  }
  if (f.from) where.push(`i.issue_date >= ${p.add(f.from)}::date`);
  if (f.to) where.push(`i.issue_date <= ${p.add(f.to)}::date`);
  if (f.customerId) where.push(`i.customer_id = ${p.add(f.customerId)}`);
  const limit = p.add(f.pageSize);
  const offset = p.add(pageOffset(f.page, f.pageSize));

  const rows = await q.query<InvoiceListRow & { totalCount: number }>(
    `SELECT i.id, i.number, i.customer_id AS "customerId", i.cust_name AS "customerName", i.issue_date AS "issueDate",
            i.due_date AS "dueDate", i.status, ${DISPLAY_STATUS(todayP)} AS "displayStatus", i.total,
            i.recur_every AS "recurEvery", i.pay_reported AS "payReported", COUNT(*) OVER () AS "totalCount"
     FROM invoices i
     WHERE ${where.join(' AND ')}
     ORDER BY i.issue_date DESC, i.id DESC
     LIMIT ${limit} OFFSET ${offset}`,
    p.list,
  );
  return { rows: rows.map(({ totalCount: _count, ...row }) => row), total: rows[0]?.totalCount ?? 0 };
}

const DETAIL_SELECT = (today: string) => `
  i.id, i.number, i.public_token AS "publicToken", i.customer_id AS "customerId", i.issue_date AS "issueDate",
  i.due_date AS "dueDate", i.tax_bp AS "taxBp", i.status, ${DISPLAY_STATUS(today)} AS "displayStatus", i.paid_on AS "paidOn",
  i.style, i.pay_reported AS "payReported", i.recur_every AS "recurEvery", i.recur_next AS "recurNext",
  i.cust_name AS "custName", i.cust_contact AS "custContact", i.cust_email AS "custEmail", i.cust_phone AS "custPhone",
  i.cust_address AS "custAddress", i.cust_gstin AS "custGstin",
  i.subtotal, i.tax_amount AS "taxAmount", i.total,
  COALESCE(jsonb_agg(jsonb_build_object('position', it.position, 'name', it.name, 'description', it.description,
                                        'qty', it.qty, 'rate', it.rate, 'amount', it.amount) ORDER BY it.position)
           FILTER (WHERE it.id IS NOT NULL), '[]'::jsonb) AS items`;

interface DetailRow {
  id: number; number: string; publicToken: string; customerId: number | null; issueDate: string; dueDate: string; taxBp: number;
  status: InvoiceStatus; displayStatus: InvoiceDetail['displayStatus']; paidOn: string | null; style: InvoiceDetail['style'];
  payReported: boolean; recurEvery: Recurrence | null; recurNext: string | null;
  custName: string; custContact: string; custEmail: string; custPhone: string; custAddress: string; custGstin: string;
  subtotal: number; taxAmount: number; total: number; items: InvoiceItem[];
}

function toDetail(r: DetailRow): InvoiceDetail {
  const { custName, custContact, custEmail, custPhone, custAddress, custGstin, ...rest } = r;
  return {
    ...rest,
    ...splitGst(r.taxAmount),
    customer: { name: custName, contact: custContact, email: custEmail, phone: custPhone, address: custAddress, gstin: custGstin },
  };
}

/** The invoice and all of its line items in one query (json aggregation), never one query per item. */
export async function getInvoice(q: Queryable, userId: number, id: number, today: string): Promise<InvoiceDetail | undefined> {
  const row = await queryMaybe<DetailRow>(
    q,
    `SELECT ${DETAIL_SELECT('$3')} FROM invoices i LEFT JOIN invoice_items it ON it.invoice_id = i.id
     WHERE i.user_id = $1 AND i.id = $2 GROUP BY i.id`,
    [userId, id, today],
  );
  return row && toDetail(row);
}

/** Customer-facing lookup by the unguessable token. Drafts are never visible. */
export async function getInvoiceByToken(q: Queryable, token: string, today: string): Promise<(InvoiceDetail & { userId: number }) | undefined> {
  const row = await queryMaybe<DetailRow & { userId: number }>(
    q,
    `SELECT ${DETAIL_SELECT('$2')}, i.user_id AS "userId" FROM invoices i LEFT JOIN invoice_items it ON it.invoice_id = i.id
     WHERE i.public_token = $1 AND i.status <> 'draft' GROUP BY i.id`,
    [token, today],
  );
  return row && { ...toDetail(row), userId: row.userId };
}

export interface InvoiceWrite {
  customerId: number | null;
  number: string;
  token: string;
  issueDate: string;
  dueDate: string;
  taxBp: number;
  status: InvoiceStatus;
  paidOn: string | null;
  style: string;
  recurEvery: Recurrence | null;
  recurNext: string | null;
  customer: { name: string; contact: string; email: string; phone: string; address: string; gstin: string };
  subtotal: number;
  taxAmount: number;
  total: number;
}

async function insertItems(q: Queryable, invoiceId: number, lines: readonly CalculatedLine[]): Promise<void> {
  const params: SqlParam[] = [invoiceId];
  const values = lines.map((line, i) => {
    params.push(i, line.name, line.description, line.qty, line.rate, line.amount);
    const b = i * 6;
    return `($1, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5}, $${b + 6}, $${b + 7})`;
  });
  // One multi-row INSERT for all items.
  await q.query(`INSERT INTO invoice_items (invoice_id, position, name, description, qty, rate, amount) VALUES ${values.join(', ')}`, params);
}

export async function insertInvoice(q: Queryable, userId: number, w: InvoiceWrite, lines: readonly CalculatedLine[]): Promise<number> {
  const row = await queryOne<{ id: number }>(
    q,
    `INSERT INTO invoices (user_id, customer_id, number, public_token, issue_date, due_date, tax_bp, status, paid_on, style,
                           recur_every, recur_next, cust_name, cust_contact, cust_email, cust_phone, cust_address, cust_gstin,
                           subtotal, tax_amount, total)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21) RETURNING id`,
    [userId, w.customerId, w.number, w.token, w.issueDate, w.dueDate, w.taxBp, w.status, w.paidOn, w.style, w.recurEvery, w.recurNext,
      w.customer.name, w.customer.contact, w.customer.email, w.customer.phone, w.customer.address, w.customer.gstin,
      w.subtotal, w.taxAmount, w.total],
  );
  await insertItems(q, row.id, lines);
  return row.id;
}

/** Replaces an invoice's content (the public token never changes). Returns false when it is not the user's. */
export async function updateInvoice(q: Queryable, userId: number, id: number, w: Omit<InvoiceWrite, 'token'>, lines: readonly CalculatedLine[]): Promise<boolean> {
  const rows = await q.query(
    `UPDATE invoices SET customer_id = $3, number = $4, issue_date = $5, due_date = $6, tax_bp = $7, status = $8, paid_on = $9,
            style = $10, recur_every = $11, recur_next = $12, cust_name = $13, cust_contact = $14, cust_email = $15,
            cust_phone = $16, cust_address = $17, cust_gstin = $18, subtotal = $19, tax_amount = $20, total = $21, updated_at = now()
     WHERE user_id = $1 AND id = $2 RETURNING id`,
    [userId, id, w.customerId, w.number, w.issueDate, w.dueDate, w.taxBp, w.status, w.paidOn, w.style, w.recurEvery, w.recurNext,
      w.customer.name, w.customer.contact, w.customer.email, w.customer.phone, w.customer.address, w.customer.gstin,
      w.subtotal, w.taxAmount, w.total],
  );
  if (!rows.length) return false;
  await q.query('DELETE FROM invoice_items WHERE invoice_id = $1', [id]);
  await insertItems(q, id, lines);
  return true;
}

export async function deleteInvoice(q: Queryable, userId: number, id: number): Promise<boolean> {
  return (await q.query('DELETE FROM invoices WHERE user_id = $1 AND id = $2 RETURNING id', [userId, id])).length > 0;
}

/** Row-locking read used before read-modify-write operations inside a transaction. */
export const lockInvoice = (q: Queryable, userId: number, id: number) =>
  queryMaybe<{ id: number; number: string; status: InvoiceStatus; issueDate: string; dueDate: string; paidOn: string | null; recurEvery: Recurrence | null; recurNext: string | null }>(
    q,
    `SELECT id, number, status, issue_date AS "issueDate", due_date AS "dueDate", paid_on AS "paidOn", recur_every AS "recurEvery", recur_next AS "recurNext"
     FROM invoices WHERE user_id = $1 AND id = $2 FOR UPDATE`,
    [userId, id],
  );

export async function setInvoiceStatus(q: Queryable, userId: number, id: number, status: InvoiceStatus, paidOn: string | null): Promise<void> {
  await q.query(
    'UPDATE invoices SET status = $3, paid_on = $4, pay_reported = CASE WHEN $3 = \'paid\' THEN false ELSE pay_reported END, updated_at = now() WHERE user_id = $1 AND id = $2',
    [userId, id, status, paidOn],
  );
}

export async function clearRecurrence(q: Queryable, userId: number, id: number): Promise<void> {
  await q.query('UPDATE invoices SET recur_every = NULL, recur_next = NULL, updated_at = now() WHERE user_id = $1 AND id = $2', [userId, id]);
}

export async function numberExists(q: Queryable, userId: number, number: string): Promise<boolean> {
  return (await q.query('SELECT 1 FROM invoices WHERE user_id = $1 AND number = $2', [userId, number])).length > 0;
}

/** A customer flags that they have paid. Only affects sent invoices; returns the owner for the audit trail. */
export const markReportedPaid = (q: Queryable, token: string) =>
  queryMaybe<{ userId: number; number: string; changed: boolean }>(
    q,
    `WITH target AS (SELECT id, user_id, number, pay_reported FROM invoices WHERE public_token = $1 AND status = 'sent'),
          upd AS (UPDATE invoices SET pay_reported = true WHERE id IN (SELECT id FROM target WHERE NOT pay_reported) RETURNING id)
     SELECT t.user_id AS "userId", t.number, (t.id IN (SELECT id FROM upd)) AS changed FROM target t`,
    [token],
  );

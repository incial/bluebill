import type { Queryable } from '../db/types';
import { queryOne } from '../db/types';
import type { BusinessProfile, InvoiceStyle, ReturnType } from '@/types/domain';

const BUSINESS_SELECT = `
  b.name, b.address, b.email, b.phone, b.footer, b.upi, b.account_name AS "accountName",
  b.account_number AS "accountNumber", b.ifsc, b.gstin, b.logo, b.template,
  b.default_tax_bp AS "defaultTaxBp", b.invoice_prefix AS "invoicePrefix", b.next_invoice_number AS "nextInvoiceNumber",
  COALESCE((SELECT jsonb_agg(jsonb_build_object('label', n.label, 'body', n.body) ORDER BY n.position)
            FROM business_notes n WHERE n.user_id = b.user_id), '[]'::jsonb) AS notes`;

export const getBusiness = (q: Queryable, userId: number) =>
  queryOne<BusinessProfile>(q, `SELECT ${BUSINESS_SELECT} FROM businesses b WHERE b.user_id = $1`, [userId]);

export async function updateBusiness(q: Queryable, userId: number, b: Omit<BusinessProfile, 'nextInvoiceNumber'>): Promise<void> {
  await q.query(
    `UPDATE businesses SET name = $2, address = $3, email = $4, phone = $5, footer = $6, upi = $7, account_name = $8,
       account_number = $9, ifsc = $10, gstin = $11, logo = $12, template = $13, default_tax_bp = $14, invoice_prefix = $15,
       updated_at = now()
     WHERE user_id = $1`,
    [userId, b.name, b.address, b.email, b.phone, b.footer, b.upi, b.accountName, b.accountNumber, b.ifsc, b.gstin, b.logo, b.template, b.defaultTaxBp, b.invoicePrefix],
  );
  await q.query('DELETE FROM business_notes WHERE user_id = $1', [userId]);
  if (b.notes.length) {
    const values = b.notes.map((_, i) => `($1, $${i * 3 + 2}, $${i * 3 + 3}, $${i * 3 + 4})`).join(', ');
    await q.query(
      `INSERT INTO business_notes (user_id, position, label, body) VALUES ${values}`,
      [userId, ...b.notes.flatMap((n, i) => [i, n.label, n.body])],
    );
  }
}

/**
 * Hands out the next invoice number atomically. The UPDATE takes a row lock, so two requests at the
 * same moment get different numbers; the caller skips any number that is already taken.
 */
export async function takeNextInvoiceNumber(q: Queryable, userId: number): Promise<{ prefix: string; seq: number }> {
  const row = await queryOne<{ prefix: string; seq: number }>(
    q,
    `UPDATE businesses SET next_invoice_number = next_invoice_number + 1 WHERE user_id = $1
     RETURNING invoice_prefix AS prefix, next_invoice_number - 1 AS seq`,
    [userId],
  );
  return row;
}

export async function listFilings(q: Queryable, userId: number, periods: readonly string[]) {
  return q.query<{ period: string; type: ReturnType }>(
    'SELECT period, return_type AS type FROM gst_filings WHERE user_id = $1 AND period = ANY($2::text[])',
    [userId, periods],
  );
}

export async function setFiling(q: Queryable, userId: number, period: string, type: ReturnType, filed: boolean): Promise<void> {
  if (filed) {
    await q.query('INSERT INTO gst_filings (user_id, period, return_type) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [userId, period, type]);
  } else {
    await q.query('DELETE FROM gst_filings WHERE user_id = $1 AND period = $2 AND return_type = $3', [userId, period, type]);
  }
}

export type { InvoiceStyle };

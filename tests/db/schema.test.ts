import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '@/server/db/types';
import { makeUser, newDb } from '../helpers';

let db: Db;
let a: number;
let b: number;

beforeAll(async () => {
  db = await newDb();
  a = (await makeUser(db, 'alice')).id;
  b = (await makeUser(db, 'bob')).id;
});
afterAll(() => db.close());

const insertInvoice = (userId: number, over: Record<string, string | number | null> = {}) => {
  const v = { number: `N-${Math.random()}`, token: `${'t'.repeat(10)}${Math.random().toString(36).slice(2)}${'x'.repeat(12)}`, issue: '2026-10-01', due: '2026-10-10', tax: 1800, status: 'sent', paid: null, cust: 'Acme', sub: 1000, taxAmt: 180, total: 1180, customerId: null, ...over };
  return db.query(
    `INSERT INTO invoices (user_id, customer_id, number, public_token, issue_date, due_date, tax_bp, status, paid_on, cust_name, subtotal, tax_amount, total)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id`,
    [userId, v.customerId, v.number, v.token, v.issue, v.due, v.tax, v.status, v.paid, v.cust, v.sub, v.taxAmt, v.total],
  );
};

describe('integrity rules enforced by the database itself', () => {
  it('rejects a total that is not subtotal + tax', async () => {
    await expect(insertInvoice(a, { total: 1000 })).rejects.toMatchObject({ code: '23514' });
  });

  it('rejects a due date before the issue date', async () => {
    await expect(insertInvoice(a, { due: '2026-09-30' })).rejects.toMatchObject({ code: '23514' });
  });

  it('a paid invoice must have a paid date, and only a paid one may have it', async () => {
    await expect(insertInvoice(a, { status: 'paid', paid: null })).rejects.toMatchObject({ code: '23514' });
    await expect(insertInvoice(a, { status: 'sent', paid: '2026-10-05' })).rejects.toMatchObject({ code: '23514' });
    await expect(insertInvoice(a, { status: 'paid', paid: '2026-10-05' })).resolves.toHaveLength(1);
  });

  it('rejects unknown statuses, out-of-range tax and blank customer names', async () => {
    await expect(insertInvoice(a, { status: 'overdue' })).rejects.toMatchObject({ code: '23514' });
    await expect(insertInvoice(a, { tax: 10_001 })).rejects.toMatchObject({ code: '23514' });
    await expect(insertInvoice(a, { cust: '   ' })).rejects.toMatchObject({ code: '23514' });
    await expect(insertInvoice(a, { sub: -1, taxAmt: 0, total: -1 })).rejects.toMatchObject({ code: '23514' });
  });

  it('invoice numbers are unique per account but reusable across accounts', async () => {
    await insertInvoice(a, { number: 'DUP-1' });
    await expect(insertInvoice(a, { number: 'DUP-1' })).rejects.toMatchObject({ code: '23505', constraint: 'invoices_user_number_key' });
    await expect(insertInvoice(b, { number: 'DUP-1' })).resolves.toHaveLength(1);
  });

  it('payment-link tokens are globally unique and long enough to be unguessable', async () => {
    const token = 'z'.repeat(22);
    await insertInvoice(a, { token });
    await expect(insertInvoice(b, { token })).rejects.toMatchObject({ code: '23505' });
    await expect(insertInvoice(a, { token: 'short' })).rejects.toMatchObject({ code: '23514' });
  });

  it("an invoice cannot point at another account's customer (composite foreign key)", async () => {
    const [bobCustomer] = await db.query<{ id: number }>("INSERT INTO customers (user_id, name) VALUES ($1, 'Bob client') RETURNING id", [b]);
    await expect(insertInvoice(a, { customerId: bobCustomer!.id })).rejects.toMatchObject({ code: '23503' });
    await expect(insertInvoice(b, { customerId: bobCustomer!.id })).resolves.toHaveLength(1);
  });

  it('deleting a customer keeps its invoices (customer_id becomes null, user_id is untouched)', async () => {
    const [c] = await db.query<{ id: number }>("INSERT INTO customers (user_id, name) VALUES ($1, 'Temp') RETURNING id", [a]);
    const [inv] = await insertInvoice(a, { customerId: c!.id });
    await db.query('DELETE FROM customers WHERE id = $1', [c!.id]);
    const [row] = await db.query<{ customer_id: number | null; user_id: number }>('SELECT customer_id, user_id FROM invoices WHERE id = $1', [(inv as { id: number }).id]);
    expect(row).toEqual({ customer_id: null, user_id: a });
  });

  it('line items must be sensible and positions unique per invoice', async () => {
    const [inv] = (await insertInvoice(a)) as { id: number }[];
    const add = (pos: number, qty: number, rate: number, amount: number) =>
      db.query("INSERT INTO invoice_items (invoice_id, position, name, qty, rate, amount) VALUES ($1, $2, 'x', $3, $4, $5)", [inv!.id, pos, qty, rate, amount]);
    await add(0, 1, 100, 100);
    await expect(add(0, 1, 100, 100)).rejects.toMatchObject({ code: '23505' });
    await expect(add(1, 0, 100, 0)).rejects.toMatchObject({ code: '23514' });
    await expect(add(2, 1, -5, 0)).rejects.toMatchObject({ code: '23514' });
  });

  it('GSTIN, template and expense category are validated', async () => {
    await expect(db.query("INSERT INTO customers (user_id, name, gstin) VALUES ($1, 'x', 'BADGSTIN')", [a])).rejects.toMatchObject({ code: '23514' });
    await expect(db.query("INSERT INTO customers (user_id, name, gstin) VALUES ($1, 'x', '32AABCA1234A1Z5')", [a])).resolves.toBeDefined();
    await expect(db.query("UPDATE businesses SET template = 'fancy' WHERE user_id = $1", [a])).rejects.toMatchObject({ code: '23514' });
    await expect(db.query("INSERT INTO expenses (user_id, expense_date, category, amount) VALUES ($1, '2026-10-01', 'Snacks', 5)", [a])).rejects.toMatchObject({ code: '23514' });
    await expect(db.query("INSERT INTO expenses (user_id, expense_date, category, amount) VALUES ($1, '2026-10-01', 'Rent', 0)", [a])).rejects.toMatchObject({ code: '23514' });
  });

  it('emails are stored lower-case and unique', async () => {
    await expect(db.query("INSERT INTO users (google_sub, email) VALUES ('s-x', 'Mixed@Example.com')")).rejects.toMatchObject({ code: '23514' });
    await expect(db.query("INSERT INTO users (google_sub, email) VALUES ('s-y', 'alice@example.com')")).rejects.toMatchObject({ code: '23505' });
  });

  it('deleting a user removes everything they own, but keeps the audit trail anonymised', async () => {
    const u = await makeUser(db, 'carol');
    await db.query("INSERT INTO customers (user_id, name) VALUES ($1, 'C')", [u.id]);
    await insertInvoice(u.id);
    await db.query("INSERT INTO expenses (user_id, expense_date, category, amount) VALUES ($1, '2026-10-01', 'Rent', 5)", [u.id]);
    await db.query('DELETE FROM users WHERE id = $1', [u.id]);
    for (const t of ['businesses', 'customers', 'invoices', 'expenses', 'sessions', 'gst_filings']) {
      const [r] = await db.query<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id = $1`, [u.id]);
      expect(r!.n, t).toBe(0);
    }
    const [orphans] = await db.query<{ n: number }>('SELECT COUNT(*) AS n FROM invoice_items WHERE invoice_id NOT IN (SELECT id FROM invoices)');
    expect(orphans!.n).toBe(0);
    const [audit] = await db.query<{ n: number }>("SELECT COUNT(*) AS n FROM audit_log WHERE actor_email = 'carol@example.com' AND user_id IS NULL");
    expect(audit!.n).toBeGreaterThan(0);
  });
});

describe('indexes', () => {
  it('has the indexes the queries rely on', async () => {
    const rows = await db.query<{ indexname: string }>("SELECT indexname FROM pg_indexes WHERE schemaname = 'public'");
    const names = rows.map((r) => r.indexname);
    for (const expected of ['invoices_user_issue_idx', 'invoices_user_status_due', 'invoices_user_paid_idx', 'invoices_customer_idx', 'invoices_recur_idx', 'customers_user_name_idx', 'expenses_user_date_idx', 'sessions_expires_idx', 'audit_created_idx', 'users_email_key', 'invoices_user_number_key']) {
      expect(names).toContain(expected);
    }
  });
});

describe('embedded database on disk', () => {
  it('creates its folder, migrates, and keeps data across restarts', async () => {
    const { mkdtempSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const { createPgliteDb } = await import('@/server/db/pglite-driver');
    const { migrate } = await import('@/server/db/migrate');
    const root = mkdtempSync(join(tmpdir(), 'bluebill-'));
    const dir = join(root, 'does', 'not', 'exist', 'yet'); // parent folders missing, like a fresh checkout
    try {
      const first = await createPgliteDb(dir);
      expect(await migrate(first)).toEqual([1]);
      await first.query("INSERT INTO users (google_sub, email) VALUES ('persist', 'persist@example.com')");
      await first.close();
      const second = await createPgliteDb(dir);
      expect(await migrate(second)).toEqual([]); // nothing left to apply
      expect(await second.query("SELECT email FROM users WHERE google_sub = 'persist'")).toEqual([{ email: 'persist@example.com' }]);
      await second.close();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

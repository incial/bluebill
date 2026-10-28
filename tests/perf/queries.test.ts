import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '@/server/db/types';
import { createInvoice, getInvoice, listInvoices } from '@/server/services/invoices';
import { getDashboard, getGst } from '@/server/services/analytics';
import { getReport } from '@/server/services/reports';
import { customerLeaderboard, accountLeaderboard } from '@/server/services/leaderboards';
import { listCustomers } from '@/server/services/customers';
import { listUsers } from '@/server/services/admin';
import { getPublicInvoice } from '@/server/services/public-invoice';
import { counting, invoiceInput, makeUser, newDb, TODAY } from '../helpers';

let db: Db;
let target: number;

/**
 * 150 accounts x 200 invoices = 30,000 invoices (+ items, customers, expenses), loaded with set-based SQL, so the
 * planner has realistic statistics and the plans below are the ones production would get.
 */
beforeAll(async () => {
  db = await newDb();
  target = (await makeUser(db, 'target')).id;
  await db.exec(`
    INSERT INTO users (google_sub, email, name) SELECT 'bulk-' || g, 'bulk' || g || '@example.com', 'Bulk ' || g FROM generate_series(1, 149) g;
    INSERT INTO businesses (user_id, name) SELECT id, 'Biz ' || id FROM users WHERE email LIKE 'bulk%';
    INSERT INTO customers (user_id, name) SELECT u.id, 'Customer ' || c FROM users u, generate_series(1, 10) c;
    INSERT INTO invoices (user_id, customer_id, number, public_token, issue_date, due_date, tax_bp, status, paid_on, cust_name, subtotal, tax_amount, total)
    SELECT u.id, c.id, 'N-' || n, md5(u.id::text || '-' || n) || substr(md5(n::text), 1, 4), d.issue, d.issue + 14, 1800,
           CASE WHEN n % 3 = 0 THEN 'paid' WHEN n % 3 = 1 THEN 'sent' ELSE 'draft' END,
           CASE WHEN n % 3 = 0 THEN d.issue + 7 END, c.name, 100000, 18000, 118000
    FROM users u
    CROSS JOIN generate_series(1, 200) n
    CROSS JOIN LATERAL (SELECT DATE '2025-01-01' + (n * 3) AS issue) d
    JOIN LATERAL (SELECT id, name FROM customers WHERE user_id = u.id ORDER BY id OFFSET (n % 10) LIMIT 1) c ON true
    WHERE u.id <> ${target};
    INSERT INTO invoice_items (invoice_id, position, name, qty, rate, amount) SELECT id, 0, 'Work', 1, 100000, 100000 FROM invoices;
    INSERT INTO expenses (user_id, expense_date, category, amount, gst)
    SELECT u.id, DATE '2026-01-01' + g, 'Rent', 50000, 9000 FROM users u, generate_series(1, 40) g;
  `);
  // the account under test gets its own 200 invoices through the real service, so its data is fully realistic
  for (let i = 0; i < 20; i += 1) {
    await createInvoice(db, target, invoiceInput({ saveCustomer: true, customer: { name: `Client ${i % 5}`, contact: '', email: '', phone: '', address: '', gstin: '' }, issueDate: `2026-0${(i % 9) + 1}-10`, dueDate: `2026-0${(i % 9) + 1}-24` }), TODAY);
  }
  await db.exec('ANALYZE');
}, 120_000);
afterAll(() => db.close());

async function plan(sql: string, params: (string | number)[]): Promise<string> {
  const rows = await db.query<{ 'QUERY PLAN': unknown }>(`EXPLAIN (FORMAT JSON) ${sql}`, params);
  return JSON.stringify(rows[0]?.['QUERY PLAN']);
}

describe('no N+1: query count does not grow with the amount of data', () => {
  it('invoice list is one query for 5 rows or 100', async () => {
    const c = counting(db);
    await listInvoices(c.db, target, { page: 1, pageSize: 5 }, TODAY);
    const small = c.count();
    c.reset();
    await listInvoices(c.db, target, { page: 1, pageSize: 100 }, TODAY);
    expect(small).toBe(1);
    expect(c.count()).toBe(1);
  });

  it('an invoice and all its items load in one query, however many items', async () => {
    const many = await createInvoice(db, target, invoiceInput({ items: Array.from({ length: 60 }, (_, i) => ({ name: `Item ${i}`, description: '', qty: 1, rate: 100 })) }), TODAY);
    const one = await createInvoice(db, target, invoiceInput(), TODAY);
    const c = counting(db);
    await getInvoice(c.db, target, many.id, TODAY);
    expect(c.count()).toBe(1);
    c.reset();
    await getInvoice(c.db, target, one.id, TODAY);
    expect(c.count()).toBe(1);
  });

  it('creating an invoice issues the same number of statements for 1 item or 60', async () => {
    const c = counting(db);
    await createInvoice(c.db, target, invoiceInput(), TODAY);
    const withOne = c.count();
    c.reset();
    await createInvoice(c.db, target, invoiceInput({ items: Array.from({ length: 60 }, (_, i) => ({ name: `I${i}`, description: '', qty: 1, rate: 100 })) }), TODAY);
    expect(c.count()).toBe(withOne);
  });

  it('every screen has a fixed number of queries', async () => {
    const c = counting(db);
    const measure = async (label: string, fn: (d: Db) => Promise<unknown>) => { c.reset(); await fn(c.db); return [label, c.count()] as const; };
    const counts = await Promise.all([]).then(async () => [
      await measure('dashboard', (d) => getDashboard(d, target, TODAY)),
      await measure('gst', (d) => getGst(d, target, '2026-05', TODAY)),
      await measure('report', (d) => getReport(d, target, { preset: 'all', page: 1, pageSize: 50 }, TODAY)),
      await measure('customer leaderboard', (d) => customerLeaderboard(d, target, { metric: 'collected', limit: 10 }, TODAY)),
      await measure('account leaderboard', (d) => accountLeaderboard(d, { metric: 'billed', limit: 10 }, TODAY)),
      await measure('customers page', (d) => listCustomers(d, target, { page: 1, pageSize: 50 })),
      await measure('admin users page (100 accounts)', (d) => listUsers(d, { sort: 'joined', page: 1, pageSize: 100 })),
    ]);
    expect(Object.fromEntries(counts)).toEqual({
      dashboard: 4, gst: 5, report: 3, // report: range lookup for "all" + summary + rows
      'customer leaderboard': 1, 'account leaderboard': 1, 'customers page': 1, 'admin users page (100 accounts)': 1,
    });
  });

  it('a public payment page costs two queries', async () => {
    const inv = await createInvoice(db, target, invoiceInput(), TODAY);
    const c = counting(db);
    await getPublicInvoice(c.db, inv.publicToken, TODAY);
    expect(c.count()).toBe(2);
  });
});

describe('query plans on 30,000 invoices use indexes, not table scans', () => {
  const noSeqScanOnInvoices = (p: string) => expect(p).not.toMatch(/"Node Type":"Seq Scan"[^}]*"Relation Name":"invoices"/);

  it.each([
    ['newest invoices first', `SELECT i.id FROM invoices i WHERE i.user_id = $1 ORDER BY i.issue_date DESC, i.id DESC LIMIT 20`, 'invoices_user_issue_idx'],
    ['overdue list', `SELECT i.id FROM invoices i WHERE i.user_id = $1 AND i.status = 'sent' AND i.due_date < $2::date`, 'invoices_user_status_due'],
    ['income by month', `SELECT SUM(total) FROM invoices WHERE user_id = $1 AND status = 'paid' AND paid_on >= $2::date`, 'invoices_user_paid_idx'],
    ['invoice by number', `SELECT id FROM invoices WHERE user_id = $1 AND number = $2`, 'invoices_user_number_key'],
  ])('%s', async (_name, sql, index) => {
    const p = await plan(sql, [target, sql.includes('$2') ? (sql.includes('number') ? 'N-1' : TODAY) : undefined].filter((x) => x !== undefined) as (string | number)[]);
    expect(p).toContain(index);
    noSeqScanOnInvoices(p);
  });

  it('payment-link lookup uses the unique token index', async () => {
    const p = await plan(`SELECT id FROM invoices WHERE public_token = $1`, ['abc']);
    expect(p).toContain('invoices_public_token_key');
  });

  it('customers are found by account and name order without sorting the table', async () => {
    const p = await plan(`SELECT id FROM customers WHERE user_id = $1 ORDER BY lower(name), id LIMIT 50`, [target]);
    expect(p).toContain('customers_user_name_idx');
  });

  it('the dashboard summary, GST slabs and report summary only touch the account\'s own invoices', async () => {
    for (const sql of [
      `SELECT COUNT(*) FROM invoices WHERE user_id = $1`,
      `SELECT tax_bp, SUM(subtotal) FROM invoices WHERE user_id = $1 AND status <> 'draft' AND issue_date BETWEEN '2026-05-01' AND '2026-05-31' GROUP BY tax_bp`,
    ]) {
      const p = await plan(sql, [target]);
      noSeqScanOnInvoices(p);
    }
  });
});

describe('speed with 30,000 invoices in the database', () => {
  it('serves the heavy pages comfortably fast', async () => {
    const timings: Record<string, number> = {};
    const time = async (label: string, fn: () => Promise<unknown>) => { const t = performance.now(); await fn(); timings[label] = Math.round(performance.now() - t); };
    await time('dashboard', () => getDashboard(db, target, TODAY));
    await time('gst', () => getGst(db, target, '2026-05', TODAY));
    await time('report', () => getReport(db, target, { preset: 'all', page: 1, pageSize: 50 }, TODAY));
    await time('invoice list', () => listInvoices(db, target, { page: 1, pageSize: 20 }, TODAY));
    await time('admin users page', () => listUsers(db, { sort: 'joined', page: 1, pageSize: 50 }));
    await time('account leaderboard (whole product)', () => accountLeaderboard(db, { metric: 'billed', from: '2025-01-01', to: '2026-12-31', limit: 10 }, TODAY));
    console.warn('timings (ms, embedded Postgres in WASM, slower than native):', JSON.stringify(timings));
    for (const [label, ms] of Object.entries(timings)) expect(ms, label).toBeLessThan(2500);
  });

  it('the admin users page returns correct per-account totals for a mid-table page', async () => {
    const page = await listUsers(db, { sort: 'name', page: 3, pageSize: 20 });
    expect(page.total).toBe(150);
    expect(page.items).toHaveLength(20);
    const sample = page.items[5]!;
    const [truth] = await db.query<{ n: number; collected: number }>(
      "SELECT COUNT(*) FILTER (WHERE status <> 'draft') AS n, COALESCE(SUM(total) FILTER (WHERE status = 'paid'), 0) AS collected FROM invoices WHERE user_id = $1", [sample.id]);
    expect(sample.invoiceCount).toBe(truth!.n);
    expect(sample.collected).toBe(truth!.collected);
  });
});

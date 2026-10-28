import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setDbForTests } from '@/server/db/client';
import { setGoogleVerifierForTests } from '@/server/auth/verifier';
import { AppError } from '@/server/http/errors';
import type { Db } from '@/server/db/types';
import { newDb } from '../helpers';
import { POST as login } from '@/app/api/auth/google/route';
import { POST as logout } from '@/app/api/auth/logout/route';
import { GET as me } from '@/app/api/auth/me/route';
import { GET as health } from '@/app/api/health/route';
import { GET as devLogin } from '@/app/api/dev/login/route';
import { GET as listInvoices, POST as createInvoice } from '@/app/api/invoices/route';
import { GET as getInvoice, PUT as putInvoice, DELETE as deleteInvoice } from '@/app/api/invoices/[id]/route';
import { POST as setStatus } from '@/app/api/invoices/[id]/status/route';
import { POST as duplicate } from '@/app/api/invoices/[id]/duplicate/route';
import { POST as generateNext } from '@/app/api/invoices/[id]/generate-next/route';
import { GET as listCustomers, POST as createCustomer } from '@/app/api/customers/route';
import { DELETE as deleteCustomer } from '@/app/api/customers/[id]/route';
import { GET as listExpenses, POST as createExpense } from '@/app/api/expenses/route';
import { GET as getBusiness, PUT as putBusiness } from '@/app/api/business/route';
import { POST as calculate } from '@/app/api/calculations/invoice/route';
import { GET as dashboard } from '@/app/api/analytics/dashboard/route';
import { GET as gst } from '@/app/api/analytics/gst/route';
import { GET as report } from '@/app/api/reports/route';
import { GET as reportCsv } from '@/app/api/reports/export/route';
import { GET as customerBoard } from '@/app/api/leaderboards/customers/route';
import { GET as publicInvoice } from '@/app/api/public/invoices/[token]/route';
import { POST as reportPaid } from '@/app/api/public/invoices/[token]/report-paid/route';
import { GET as adminStats } from '@/app/api/admin/stats/route';
import { GET as adminUsers } from '@/app/api/admin/users/route';
import { PATCH as patchUser } from '@/app/api/admin/users/[id]/route';
import { GET as adminActivity } from '@/app/api/admin/activity/route';
import { GET as adminBoard } from '@/app/api/admin/leaderboards/accounts/route';

const HOST = 'bluebill.test';
let db: Db;
let ipCounter = 0;

const PROFILES: Record<string, { sub: string; email: string; name: string; picture: string }> = {
  alice: { sub: 'g-alice', email: 'alice@example.com', name: 'Alice', picture: '' },
  bob: { sub: 'g-bob', email: 'bob@example.com', name: 'Bob', picture: '' },
  root: { sub: 'g-root', email: 'root@example.com', name: 'Root', picture: '' },
};

/** Responses are inspected loosely in these tests. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

type Handler = (req: Request, seg?: { params?: Promise<Record<string, string>> }) => Promise<Response>;

/** A tiny browser: keeps one cookie, uses a fresh client IP per request unless told otherwise. */
function browser(ip?: string) {
  let cookie = '';
  async function call(handler: Handler, method: string, path: string, opts: { body?: unknown; params?: Record<string, string>; headers?: Record<string, string>; raw?: string } = {}) {
    const headers: Record<string, string> = { host: HOST, 'x-forwarded-for': ip ?? `10.0.0.${(ipCounter += 1)}`, ...(cookie ? { cookie } : {}), ...(opts.headers ?? {}) };
    if (opts.body !== undefined || opts.raw !== undefined) headers['content-type'] = headers['content-type'] ?? 'application/json';
    const res = await handler(new Request(`http://${HOST}${path}`, { method, headers, body: opts.raw ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body)) }), { params: Promise.resolve(opts.params ?? {}) });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.startsWith(`bb_session=;`) ? '' : set.split(';')[0] ?? '';
    const text = await res.text();
    let json: Json = null;
    try { json = JSON.parse(text) as Json; } catch { /* not json */ }
    return { status: res.status, json, text, headers: res.headers };
  }
  return {
    call,
    get cookie() { return cookie; },
    async signIn(name: string) {
      const r = await call(login, 'POST', '/api/auth/google', { body: { credential: `credential-${name}-padding-padding` } });
      expect(r.status).toBe(200);
      return r.json.user;
    },
  };
}

const invoiceBody = (over: Record<string, unknown> = {}) => ({
  customer: { name: 'Acme', contact: 'P', email: 'p@acme.test', phone: '1', address: 'Kochi', gstin: '' },
  issueDate: '2026-10-01', dueDate: '2026-10-15', taxBp: 1800, status: 'sent', items: [{ name: 'Design', description: '', qty: 2, rate: 500_000 }], ...over,
});

beforeAll(async () => {
  vi.stubEnv('ADMIN_EMAILS', 'root@example.com');
  vi.stubEnv('TRUST_PROXY', '1');
  db = await newDb();
  setDbForTests(db);
  setGoogleVerifierForTests(async (credential) => {
    const name = /^credential-(\w+)-/.exec(credential)?.[1] ?? '';
    const p = PROFILES[name];
    if (!p) throw new AppError(401, 'unauthorized', 'Google sign-in could not be verified. Please try again.');
    return p;
  });
});
afterAll(async () => {
  setDbForTests(null);
  setGoogleVerifierForTests(null);
  vi.unstubAllEnvs();
  await db.close();
});

describe('authentication', () => {
  it('protected endpoints answer 401 without a session', async () => {
    const b = browser();
    const cases: [Handler, string, string][] = [
      [me, 'GET', '/api/auth/me'], [listInvoices, 'GET', '/api/invoices'], [createInvoice, 'POST', '/api/invoices'], [listCustomers, 'GET', '/api/customers'],
      [listExpenses, 'GET', '/api/expenses'], [getBusiness, 'GET', '/api/business'], [dashboard, 'GET', '/api/analytics/dashboard'], [gst, 'GET', '/api/analytics/gst'],
      [report, 'GET', '/api/reports'], [customerBoard, 'GET', '/api/leaderboards/customers'], [calculate, 'POST', '/api/calculations/invoice'], [adminStats, 'GET', '/api/admin/stats'],
    ];
    for (const [handler, method, path] of cases) {
      const r = await b.call(handler, method, path, method === 'POST' ? { body: {} } : {});
      expect(r.status, path).toBe(401);
      expect(r.json.error.code).toBe('unauthorized');
    }
  });

  it('a verified Google credential signs in with an HttpOnly, SameSite cookie; logout ends it', async () => {
    const b = browser();
    const res = await b.call(login, 'POST', '/api/auth/google', { body: { credential: 'credential-alice-padding-padding' } });
    expect(res.status).toBe(200);
    expect(res.json.user).toMatchObject({ email: 'alice@example.com', role: 'user' });
    const set = res.headers.get('set-cookie')!;
    expect(set).toMatch(/^bb_session=/);
    expect(set).toMatch(/HttpOnly/);
    expect(set).toMatch(/SameSite=Lax/);
    expect((await b.call(me, 'GET', '/api/auth/me')).json.user.email).toBe('alice@example.com');
    const stolen = b.cookie;
    expect((await b.call(logout, 'POST', '/api/auth/logout', { body: {} })).status).toBe(200);
    expect((await b.call(me, 'GET', '/api/auth/me')).status).toBe(401);
    expect((await browser().call(me, 'GET', '/api/auth/me', { headers: { cookie: stolen } })).status).toBe(401); // server-side invalidation
  });

  it('a bad credential or malformed body never signs anyone in', async () => {
    const b = browser();
    const bad = await b.call(login, 'POST', '/api/auth/google', { body: { credential: 'credential-mallory-padding-padding' } });
    expect(bad.status).toBe(401);
    expect(bad.headers.get('set-cookie')).toBeNull();
    expect((await b.call(login, 'POST', '/api/auth/google', { body: {} })).status).toBe(400);
    expect((await b.call(login, 'POST', '/api/auth/google', { body: { credential: 'short' } })).status).toBe(400);
  });

  it('sign-in is rate limited per client IP', async () => {
    const b = browser('203.0.113.9');
    let last = 0;
    for (let i = 0; i < 35; i += 1) last = (await b.call(login, 'POST', '/api/auth/google', { body: { credential: 'credential-mallory-padding-padding' } })).status;
    expect(last).toBe(429);
  });

  it('the dev login exists only when explicitly enabled outside production', async () => {
    const b = browser();
    expect((await b.call(devLogin, 'GET', '/api/dev/login?email=x@example.com')).status).toBe(404);
    vi.stubEnv('ALLOW_DEV_LOGIN', '1');
    const ok = await b.call(devLogin, 'GET', '/api/dev/login?email=dev@example.com&next=/invoices');
    expect(ok.status).toBe(302);
    expect(ok.headers.get('location')).toBe('/invoices');
    const evil = await browser().call(devLogin, 'GET', '/api/dev/login?email=dev2@example.com&next=//evil.example');
    expect(evil.headers.get('location')).toBe('/dashboard'); // open redirect refused
    vi.stubEnv('NODE_ENV', 'production');
    expect((await browser().call(devLogin, 'GET', '/api/dev/login')).status).toBe(404); // never in production
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('ALLOW_DEV_LOGIN', '');
  });

  it('health check touches the database', async () => {
    const r = await health();
    expect(r.status).toBe(200);
  });
});

describe('request hygiene', () => {
  it('rejects cross-site writes, non-JSON bodies, broken JSON and oversized values', async () => {
    const b = browser();
    await b.signIn('alice');
    expect((await b.call(createInvoice, 'POST', '/api/invoices', { body: invoiceBody(), headers: { origin: 'https://evil.example' } })).status).toBe(403);
    expect((await b.call(createInvoice, 'POST', '/api/invoices', { body: invoiceBody(), headers: { origin: `http://${HOST}` } })).status).toBe(201);
    expect((await b.call(createInvoice, 'POST', '/api/invoices', { raw: 'a=b', headers: { 'content-type': 'text/plain' } })).status).toBe(415);
    expect((await b.call(createInvoice, 'POST', '/api/invoices', { raw: '{oops' })).status).toBe(400);
  });

  it('validation errors say which field is wrong', async () => {
    const b = browser();
    await b.signIn('alice');
    const r = await b.call(createInvoice, 'POST', '/api/invoices', { body: invoiceBody({ issueDate: '2026-02-30', taxBp: 20_000, items: [{ name: '', description: '', qty: 0, rate: -1 }] }) });
    expect(r.status).toBe(400);
    const paths = r.json.error.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(['issueDate', 'taxBp', 'items.0.name', 'items.0.qty', 'items.0.rate']));
  });

  it('rejects fractional paise, over-precise quantities and empty item lists', async () => {
    const b = browser();
    await b.signIn('alice');
    for (const items of [[{ name: 'x', description: '', qty: 1, rate: 10.5 }], [{ name: 'x', description: '', qty: 1.0001, rate: 10 }], []]) {
      expect((await b.call(createInvoice, 'POST', '/api/invoices', { body: invoiceBody({ items }) })).status).toBe(400);
    }
  });

  it('path ids must be positive integers', async () => {
    const b = browser();
    await b.signIn('alice');
    for (const id of ['abc', '-1', '0', '1.5']) expect((await b.call(getInvoice, 'GET', `/api/invoices/${id}`, { params: { id } })).status, id).toBe(400);
    expect((await b.call(getInvoice, 'GET', '/api/invoices/99999', { params: { id: '99999' } })).status).toBe(404);
  });

  it('list endpoints cap page size and reject nonsense', async () => {
    const b = browser();
    await b.signIn('alice');
    expect((await b.call(listInvoices, 'GET', '/api/invoices?pageSize=1000')).status).toBe(400);
    expect((await b.call(listInvoices, 'GET', '/api/invoices?page=0')).status).toBe(400);
    expect((await b.call(listInvoices, 'GET', '/api/invoices?status=weird')).status).toBe(400);
    expect((await b.call(listInvoices, 'GET', '/api/invoices?status=&q=')).status).toBe(200); // empty filters mean "no filter"
  });
});

describe('invoice workflow over HTTP', () => {
  it('create, read, edit, mark paid, duplicate, recur and delete', async () => {
    const b = browser();
    await b.signIn('alice');
    const created = await b.call(createInvoice, 'POST', '/api/invoices', { body: invoiceBody({ recurEvery: 'Monthly' }) });
    expect(created.status).toBe(201);
    const inv = created.json;
    expect(inv.total).toBe(1_180_000);
    expect(inv.number).toMatch(/^INV-\d+$/);

    const list = await b.call(listInvoices, 'GET', '/api/invoices?pageSize=5');
    expect(list.json.items.some((i: { id: number }) => i.id === inv.id)).toBe(true);

    const edited = await b.call(putInvoice, 'PUT', `/api/invoices/${inv.id}`, { params: { id: String(inv.id) }, body: invoiceBody({ taxBp: 500, recurEvery: 'Monthly' }) });
    expect(edited.json.total).toBe(1_050_000);

    const paid = await b.call(setStatus, 'POST', `/api/invoices/${inv.id}/status`, { params: { id: String(inv.id) }, body: { status: 'paid', paidOn: '2026-10-05' } });
    expect(paid.json).toMatchObject({ status: 'paid', paidOn: '2026-10-05', displayStatus: 'paid' });

    const copy = await b.call(duplicate, 'POST', `/api/invoices/${inv.id}/duplicate`, { params: { id: String(inv.id) }, body: {} });
    expect(copy.status).toBe(201);
    expect(copy.json).toMatchObject({ status: 'draft', total: 1_050_000 });

    const next = await b.call(generateNext, 'POST', `/api/invoices/${inv.id}/generate-next`, { params: { id: String(inv.id) }, body: {} });
    expect(next.status).toBe(201);
    expect((await b.call(generateNext, 'POST', `/api/invoices/${inv.id}/generate-next`, { params: { id: String(inv.id) }, body: {} })).status).toBe(409);

    expect((await b.call(deleteInvoice, 'DELETE', `/api/invoices/${copy.json.id}`, { params: { id: String(copy.json.id) } })).status).toBe(200);
    expect((await b.call(getInvoice, 'GET', `/api/invoices/${copy.json.id}`, { params: { id: String(copy.json.id) } })).status).toBe(404);
  });

  it('the calculation endpoint returns exactly the totals the invoice is saved with', async () => {
    const b = browser();
    await b.signIn('alice');
    const items = [{ name: 'A', description: '', qty: 3, rate: 33_333 }, { name: 'B', description: '', qty: 1.5, rate: 12_345 }];
    const calc = await b.call(calculate, 'POST', '/api/calculations/invoice', { body: { taxBp: 1200, items: items.map(({ qty, rate }) => ({ qty, rate })) } });
    const saved = await b.call(createInvoice, 'POST', '/api/invoices', { body: invoiceBody({ taxBp: 1200, items }) });
    expect(calc.status).toBe(200);
    expect(saved.json).toMatchObject({ subtotal: calc.json.subtotal, taxAmount: calc.json.taxAmount, cgst: calc.json.cgst, sgst: calc.json.sgst, total: calc.json.total });
    expect(saved.json.items.map((i: { amount: number }) => i.amount)).toEqual(calc.json.lineAmounts);
    expect(calc.json.totalInWords).toMatch(/^Rupees .* only$/);
  });

  it("one account cannot see or change another's data through any endpoint", async () => {
    const a = browser(), b = browser();
    await a.signIn('alice');
    await b.signIn('bob');
    const inv = (await a.call(createInvoice, 'POST', '/api/invoices', { body: invoiceBody({ saveCustomer: true }) })).json;
    const id = String(inv.id);
    expect((await b.call(getInvoice, 'GET', `/api/invoices/${id}`, { params: { id } })).status).toBe(404);
    expect((await b.call(putInvoice, 'PUT', `/api/invoices/${id}`, { params: { id }, body: invoiceBody() })).status).toBe(404);
    expect((await b.call(setStatus, 'POST', `/api/invoices/${id}/status`, { params: { id }, body: { status: 'paid' } })).status).toBe(404);
    expect((await b.call(deleteInvoice, 'DELETE', `/api/invoices/${id}`, { params: { id } })).status).toBe(404);
    expect((await b.call(deleteCustomer, 'DELETE', `/api/customers/${inv.customerId}`, { params: { id: String(inv.customerId) } })).status).toBe(404);
    expect((await b.call(createInvoice, 'POST', '/api/invoices', { body: invoiceBody({ customerId: inv.customerId }) })).status).toBe(400);
    const bobList = await b.call(listInvoices, 'GET', '/api/invoices?pageSize=100');
    expect(bobList.json.items.every((i: { id: number }) => i.id !== inv.id)).toBe(true);
  });
});

describe('customers, expenses and settings', () => {
  it('manages customers and refuses to delete one that has invoices', async () => {
    const b = browser();
    await b.signIn('alice');
    const c = await b.call(createCustomer, 'POST', '/api/customers', { body: { name: 'Zeta Corp', gstin: '32aabca1234a1z5' } });
    expect(c.status).toBe(201);
    expect(c.json.gstin).toBe('32AABCA1234A1Z5'); // normalised
    expect((await b.call(createCustomer, 'POST', '/api/customers', { body: { name: 'Bad', gstin: 'nope' } })).status).toBe(400);
    await b.call(createInvoice, 'POST', '/api/invoices', { body: invoiceBody({ customerId: c.json.id }) });
    expect((await b.call(deleteCustomer, 'DELETE', `/api/customers/${c.json.id}`, { params: { id: String(c.json.id) } })).status).toBe(409);
    const list = await b.call(listCustomers, 'GET', '/api/customers?q=zeta');
    expect(list.json.items[0]).toMatchObject({ name: 'Zeta Corp', invoiceCount: 1 });
  });

  it('records expenses and filters them by month', async () => {
    const b = browser();
    await b.signIn('bob');
    await b.call(createExpense, 'POST', '/api/expenses', { body: { date: '2026-10-03', category: 'Software', name: 'Tools', amount: 740_000, gst: 133_200 } });
    await b.call(createExpense, 'POST', '/api/expenses', { body: { date: '2026-09-30', category: 'Rent', name: '', amount: 100_000, gst: 0 } });
    const oct = await b.call(listExpenses, 'GET', '/api/expenses?month=2026-10');
    expect(oct.json).toMatchObject({ total: 1, totalAmount: 740_000, totalGst: 133_200 });
    expect((await b.call(listExpenses, 'GET', '/api/expenses')).json.total).toBe(2);
    expect((await b.call(createExpense, 'POST', '/api/expenses', { body: { date: '2026-10-03', category: 'Snacks', amount: 5 } })).status).toBe(400);
    expect((await b.call(createExpense, 'POST', '/api/expenses', { body: { date: '2026-10-03', category: 'Rent', amount: 0 } })).status).toBe(400);
  });

  it('updates the business profile and rejects bad logos and GSTINs', async () => {
    const b = browser();
    await b.signIn('alice');
    const current = (await b.call(getBusiness, 'GET', '/api/business')).json;
    const { nextInvoiceNumber: _ignored, ...editable } = current;
    const ok = await b.call(putBusiness, 'PUT', '/api/business', { body: { ...editable, name: 'Alice Studio', gstin: '32AAAAA0000A1Z5', invoicePrefix: 'AS', notes: [{ label: 'Terms', body: 'Pay in 14 days' }] } });
    expect(ok.status).toBe(200);
    expect(ok.json).toMatchObject({ name: 'Alice Studio', invoicePrefix: 'AS', notes: [{ label: 'Terms', body: 'Pay in 14 days' }] });
    expect((await b.call(putBusiness, 'PUT', '/api/business', { body: { ...editable, logo: 'javascript:alert(1)' } })).status).toBe(400);
    expect((await b.call(putBusiness, 'PUT', '/api/business', { body: { ...editable, gstin: 'BAD' } })).status).toBe(400);
    const first = await b.call(createInvoice, 'POST', '/api/invoices', { body: invoiceBody() });
    expect(first.json.number).toMatch(/^AS-\d+$/);
  });
});

describe('analytics, reports and leaderboards over HTTP', () => {
  it('serves dashboard, GST, report, CSV and leaderboard from separate endpoints', async () => {
    const b = browser();
    await b.signIn('alice');
    const d = await b.call(dashboard, 'GET', '/api/analytics/dashboard');
    expect(d.status).toBe(200);
    expect(d.json.months).toHaveLength(6);
    expect((await b.call(gst, 'GET', '/api/analytics/gst?month=2026-10')).json.month).toBe('2026-10');
    expect((await b.call(gst, 'GET', '/api/analytics/gst?month=2026-13')).status).toBe(400);
    const rep = await b.call(report, 'GET', '/api/reports?preset=all');
    expect(rep.json.preset).toBe('all');
    expect((await b.call(report, 'GET', '/api/reports?preset=custom&from=2026-10-10&to=2026-10-01')).status).toBe(400);
    const csv = await b.call(reportCsv, 'GET', '/api/reports/export?preset=all');
    expect(csv.headers.get('content-type')).toMatch(/text\/csv/);
    expect(csv.headers.get('content-disposition')).toMatch(/attachment; filename="report-.*\.csv"/);
    const board = await b.call(customerBoard, 'GET', '/api/leaderboards/customers?metric=billed&limit=3');
    expect(board.json.metric).toBe('billed');
    expect((await b.call(customerBoard, 'GET', '/api/leaderboards/customers?metric=richest')).status).toBe(400);
  });
});

describe('public payment links', () => {
  it('show one invoice and the seller payment details to anyone, and nothing else', async () => {
    const owner = browser();
    await owner.signIn('alice');
    const inv = (await owner.call(createInvoice, 'POST', '/api/invoices', { body: invoiceBody({ customer: { name: 'Hidden Co', contact: 'Rita', email: 'secret@hidden.test', phone: '9876543210', address: 'Secret Street', gstin: '' } }) })).json;
    await owner.call(createInvoice, 'POST', '/api/invoices', { body: invoiceBody() });
    const visitor = browser();
    const r = await visitor.call(publicInvoice, 'GET', `/api/public/invoices/${inv.publicToken}`, { params: { token: inv.publicToken } });
    expect(r.status).toBe(200);
    expect(r.json.invoice.number).toBe(inv.number);
    expect(r.json.invoice.customer.name).toBe('Hidden Co');
    for (const secret of ['secret@hidden.test', '9876543210', 'Secret Street', 'g-alice', 'google_sub']) expect(r.text.includes(secret), secret).toBe(false);
    expect(r.json.seller.name).toBeDefined();
  });

  it('numeric ids, unknown tokens and drafts are all 404', async () => {
    const owner = browser();
    await owner.signIn('alice');
    const draft = (await owner.call(createInvoice, 'POST', '/api/invoices', { body: invoiceBody({ status: 'draft' }) })).json;
    const v = browser();
    for (const token of [String(draft.id), 'a'.repeat(22), draft.publicToken, 'x']) {
      expect((await v.call(publicInvoice, 'GET', `/api/public/invoices/${token}`, { params: { token } })).status, token).toBe(404);
    }
  });

  it('"I have paid" flags a sent invoice once and the owner sees it', async () => {
    const owner = browser();
    await owner.signIn('alice');
    const inv = (await owner.call(createInvoice, 'POST', '/api/invoices', { body: invoiceBody() })).json;
    const v = browser();
    const url = `/api/public/invoices/${inv.publicToken}/report-paid`;
    expect((await v.call(reportPaid, 'POST', url, { params: { token: inv.publicToken }, body: {} })).status).toBe(200);
    expect((await v.call(reportPaid, 'POST', url, { params: { token: inv.publicToken }, body: {} })).status).toBe(200);
    expect((await owner.call(getInvoice, 'GET', `/api/invoices/${inv.id}`, { params: { id: String(inv.id) } })).json.payReported).toBe(true);
    const [n] = await db.query<{ n: number }>("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'invoice.reported_paid' AND detail = $1", [`Invoice ${inv.number}`]);
    expect(n!.n).toBe(1);
  });

  it('the public endpoints are rate limited per IP', async () => {
    const v = browser('198.51.100.7');
    let last = 0;
    for (let i = 0; i < 65; i += 1) last = (await v.call(publicInvoice, 'GET', '/api/public/invoices/zzzz', { params: { token: 'zzzz' } })).status;
    expect(last).toBe(429);
  });
});

describe('admin API', () => {
  it('is closed to ordinary users and open to admins', async () => {
    const user = browser(), admin = browser();
    await user.signIn('alice');
    await admin.signIn('root');
    for (const [h, p] of [[adminStats, '/api/admin/stats'], [adminUsers, '/api/admin/users'], [adminActivity, '/api/admin/activity'], [adminBoard, '/api/admin/leaderboards/accounts']] as [Handler, string][]) {
      expect((await user.call(h, 'GET', p)).status, p).toBe(403);
      expect((await admin.call(h, 'GET', p)).status, p).toBe(200);
    }
  });

  it('lists, searches and paginates accounts', async () => {
    const admin = browser();
    await admin.signIn('root');
    const all = await admin.call(adminUsers, 'GET', '/api/admin/users?pageSize=2&sort=name');
    expect(all.json.items).toHaveLength(2);
    expect(all.json.total).toBeGreaterThanOrEqual(3);
    expect((await admin.call(adminUsers, 'GET', '/api/admin/users?q=alice')).json.items.map((u: { email: string }) => u.email)).toEqual(['alice@example.com']);
    expect((await admin.call(adminUsers, 'GET', '/api/admin/users?sort=hack;drop')).status).toBe(400);
  });

  it('suspends a user, ending their session, and protects root admins and yourself', async () => {
    const admin = browser(), victim = browser();
    const root = await admin.signIn('root');
    const bob = await victim.signIn('bob');
    expect((await admin.call(patchUser, 'PATCH', `/api/admin/users/${bob.id}`, { params: { id: String(bob.id) }, body: { status: 'suspended' } })).status).toBe(200);
    expect((await victim.call(me, 'GET', '/api/auth/me')).status).toBe(401);
    expect((await browser().call(login, 'POST', '/api/auth/google', { body: { credential: 'credential-bob-padding-padding' } })).status).toBe(403);
    await admin.call(patchUser, 'PATCH', `/api/admin/users/${bob.id}`, { params: { id: String(bob.id) }, body: { status: 'active' } });
    expect((await browser().call(login, 'POST', '/api/auth/google', { body: { credential: 'credential-bob-padding-padding' } })).status).toBe(200);
    expect((await admin.call(patchUser, 'PATCH', `/api/admin/users/${root.id}`, { params: { id: String(root.id) }, body: { role: 'user' } })).status).toBe(400);
    expect((await admin.call(patchUser, 'PATCH', `/api/admin/users/${bob.id}`, { params: { id: String(bob.id) }, body: {} })).status).toBe(400);
    const log = (await admin.call(adminActivity, 'GET', '/api/admin/activity?limit=100')).json.activity;
    expect(log.some((e: { action: string }) => e.action === 'admin.status')).toBe(true);
  });
});

describe('errors never leak internals', () => {
  const spy = beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => undefined));
  afterEach(() => vi.restoreAllMocks());
  void spy;

  it('an unexpected failure is a generic 500 with no stack trace or SQL', async () => {
    const b = browser();
    await b.signIn('alice');
    const original = db.query.bind(db);
    db.query = () => Promise.reject(new Error('relation "secret_table" does not exist'));
    const r = await b.call(dashboard, 'GET', '/api/analytics/dashboard');
    db.query = original;
    expect(r.status).toBe(500);
    expect(r.text).not.toMatch(/secret_table|relation|stack/i);
    expect(r.json.error.code).toBe('internal');
  });
});

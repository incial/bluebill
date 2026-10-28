import { createMemoryDb } from '@/server/db/client';
import type { Db, Queryable, SqlParam } from '@/server/db/types';
import { signInWithGoogle } from '@/server/auth/session';
import { createInvoice } from '@/server/services/invoices';
import type { InvoiceBody } from '@/server/validation/schemas';
import type { SessionUser } from '@/types/domain';

export const TODAY = '2026-10-23';

export async function newDb(): Promise<Db> {
  return createMemoryDb();
}

let counter = 0;
export async function makeUser(db: Db, name: string, opts: { admin?: boolean } = {}): Promise<SessionUser> {
  counter += 1;
  return signInWithGoogle(db, { sub: `sub-${name}-${counter}`, email: `${name}@example.com`, name, picture: '' }, opts.admin ? [`${name}@example.com`] : [], '127.0.0.1');
}

export function invoiceInput(overrides: Partial<InvoiceBody> = {}): InvoiceBody {
  return {
    customer: { name: 'Acme Traders', contact: 'Priya', email: 'priya@acme.test', phone: '99999', address: 'Kochi', gstin: '' },
    saveCustomer: false,
    issueDate: '2026-10-01',
    dueDate: '2026-10-15',
    taxBp: 1800,
    status: 'sent',
    style: 'standard',
    recurEvery: null,
    items: [{ name: 'Design', description: '', qty: 2, rate: 500_000 }],
    ...overrides,
  };
}

export const create = (db: Db, userId: number, overrides: Partial<InvoiceBody> = {}) => createInvoice(db, userId, invoiceInput(overrides), TODAY);

/** Wraps a database so tests can count how many statements a piece of code issues. */
export function counting(db: Db): { db: Db; count: () => number; reset: () => void; statements: string[] } {
  const statements: string[] = [];
  const wrap = (q: Queryable): Queryable => ({
    query: (sql: string, params?: readonly SqlParam[]) => {
      statements.push(sql);
      return q.query(sql, params);
    },
    exec: (sql: string) => {
      statements.push(sql);
      return q.exec(sql);
    },
  });
  const wrapped: Db = {
    kind: db.kind,
    ...wrap(db),
    transaction: (fn) => db.transaction((tx) => fn(wrap(tx))),
    close: () => db.close(),
  };
  return { db: wrapped, count: () => statements.length, reset: () => { statements.length = 0; }, statements };
}

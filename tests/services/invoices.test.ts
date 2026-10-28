import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '@/server/db/types';
import { changeStatus, deleteInvoice, duplicateInvoice, generateNextRecurring, getInvoice, listInvoices, updateInvoice } from '@/server/services/invoices';
import { listCustomers, deleteCustomer } from '@/server/services/customers';
import { AppError } from '@/server/http/errors';
import { create, invoiceInput, makeUser, newDb, TODAY } from '../helpers';

let db: Db;
let alice: number;
let bob: number;

beforeAll(async () => {
  db = await newDb();
  alice = (await makeUser(db, 'alice')).id;
  bob = (await makeUser(db, 'bob')).id;
});
afterAll(() => db.close());

const failsWith = (promise: Promise<unknown>, status: number) => expect(promise).rejects.toSatisfy((e: unknown) => e instanceof AppError && e.status === status);
const q = { page: 1, pageSize: 50 };

describe('creating invoices', () => {
  it('stores server-calculated totals, line amounts and a payment token', async () => {
    const inv = await create(db, alice, { items: [{ name: 'A', description: '', qty: 2, rate: 500_000 }, { name: 'B', description: 'x', qty: 3, rate: 33_333 }] });
    expect(inv.subtotal).toBe(1_000_000 + 99_999);
    expect(inv.taxAmount).toBe(Math.round(1_099_999 * 0.18));
    expect(inv.total).toBe(inv.subtotal + inv.taxAmount);
    expect(inv.cgst + inv.sgst).toBe(inv.taxAmount);
    expect(inv.items.map((i) => i.amount)).toEqual([1_000_000, 99_999]);
    expect(inv.items.reduce((s, i) => s + i.amount, 0)).toBe(inv.subtotal);
    expect(inv.publicToken).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });

  it('numbers invoices sequentially from the account counter, per account', async () => {
    const x = await create(db, bob);
    const y = await create(db, bob);
    expect(x.number).toBe('INV-1');
    expect(y.number).toBe('INV-2');
    expect((await create(db, bob, { number: 'CUSTOM-7' })).number).toBe('CUSTOM-7');
    expect((await create(db, bob)).number).toBe('INV-3');
  });

  it('skips counter numbers that were already taken by hand', async () => {
    const u = (await makeUser(db, 'dora')).id;
    await create(db, u, { number: 'INV-1' });
    await create(db, u, { number: 'INV-2' });
    expect((await create(db, u)).number).toBe('INV-3');
  });

  it('concurrent creates never hand out the same number', async () => {
    const u = (await makeUser(db, 'erin')).id;
    const results = await Promise.all(Array.from({ length: 10 }, () => create(db, u)));
    expect(new Set(results.map((r) => r.number)).size).toBe(10);
  });

  it('refuses a taken explicit number with a 409', async () => {
    await create(db, alice, { number: 'TAKEN-1' });
    await failsWith(create(db, alice, { number: 'TAKEN-1' }), 409);
  });

  it('saves the customer on request and links the invoice to it', async () => {
    const inv = await create(db, alice, { saveCustomer: true, customer: { name: 'Saved Client', contact: '', email: '', phone: '', address: '', gstin: '' } });
    expect(inv.customerId).not.toBeNull();
    const { items } = await listCustomers(db, alice, { q: 'saved', page: 1, pageSize: 10 });
    expect(items.map((c) => c.name)).toEqual(['Saved Client']);
    expect(items[0]!.invoiceCount).toBe(1);
  });

  it("rejects another account's customer id", async () => {
    const own = await create(db, bob, { saveCustomer: true });
    await failsWith(create(db, alice, { customerId: own.customerId }), 400);
  });

  it('schedules the next occurrence for recurring invoices', async () => {
    const inv = await create(db, alice, { recurEvery: 'Monthly', issueDate: '2026-01-31', dueDate: '2026-02-14' });
    expect(inv.recurNext).toBe('2026-02-28'); // clamped, not 3 March
  });
});

describe('editing', () => {
  it('recalculates totals and keeps the payment token', async () => {
    const inv = await create(db, alice);
    const edited = await updateInvoice(db, alice, inv.id, invoiceInput({ taxBp: 500, items: [{ name: 'Only', description: '', qty: 1, rate: 100_000 }] }), TODAY);
    expect(edited.total).toBe(105_000);
    expect(edited.publicToken).toBe(inv.publicToken);
    expect(edited.items).toHaveLength(1);
  });

  it('a paid invoice stays paid and keeps its paid date when edited', async () => {
    const inv = await create(db, alice);
    await changeStatus(db, alice, inv.id, 'paid', '2026-10-05', TODAY);
    const edited = await updateInvoice(db, alice, inv.id, invoiceInput({ status: 'draft' }), TODAY);
    expect(edited.status).toBe('paid');
    expect(edited.paidOn).toBe('2026-10-05');
  });

  it('editing does not reset the recurring schedule when the frequency is unchanged', async () => {
    const inv = await create(db, alice, { recurEvery: 'Monthly' });
    const edited = await updateInvoice(db, alice, inv.id, invoiceInput({ recurEvery: 'Monthly', issueDate: '2026-10-20', dueDate: '2026-10-30' }), TODAY);
    expect(edited.recurNext).toBe(inv.recurNext);
    const weekly = await updateInvoice(db, alice, inv.id, invoiceInput({ recurEvery: 'Weekly', issueDate: '2026-10-20', dueDate: '2026-10-30' }), TODAY);
    expect(weekly.recurNext).toBe('2026-10-27');
    const stopped = await updateInvoice(db, alice, inv.id, invoiceInput({ recurEvery: null }), TODAY);
    expect(stopped.recurEvery).toBeNull();
    expect(stopped.recurNext).toBeNull();
  });

  it('number changes must stay unique', async () => {
    const x = await create(db, alice);
    const y = await create(db, alice);
    await failsWith(updateInvoice(db, alice, y.id, invoiceInput({ number: x.number }), TODAY), 409);
    expect((await updateInvoice(db, alice, y.id, invoiceInput({ number: y.number }), TODAY)).number).toBe(y.number);
  });

  it('a failed edit changes nothing (items are not lost)', async () => {
    const inv = await create(db, alice, { items: [{ name: 'Keep me', description: '', qty: 1, rate: 100 }] });
    const other = await create(db, alice);
    await failsWith(updateInvoice(db, alice, inv.id, invoiceInput({ number: other.number, items: [{ name: 'Replace', description: '', qty: 1, rate: 1 }] }), TODAY), 409);
    expect((await getInvoice(db, alice, inv.id, TODAY)).items[0]!.name).toBe('Keep me');
  });
});

describe('status changes', () => {
  it('follows draft -> sent -> paid -> sent and never back to draft', async () => {
    const inv = await create(db, alice, { status: 'draft' });
    expect((await changeStatus(db, alice, inv.id, 'sent', undefined, TODAY)).status).toBe('sent');
    const paid = await changeStatus(db, alice, inv.id, 'paid', undefined, TODAY);
    expect(paid.status).toBe('paid');
    expect(paid.paidOn).toBe(TODAY);
    const undone = await changeStatus(db, alice, inv.id, 'sent', undefined, TODAY);
    expect(undone.paidOn).toBeNull();
    await failsWith(changeStatus(db, alice, inv.id, 'draft', undefined, TODAY), 400);
  });

  it('refuses a payment date before the issue date', async () => {
    const inv = await create(db, alice, { issueDate: '2026-10-10', dueDate: '2026-10-20' });
    await failsWith(changeStatus(db, alice, inv.id, 'paid', '2026-10-09', TODAY), 400);
  });

  it('derives pending/overdue from the due date: due today is still pending', async () => {
    const dueToday = await create(db, alice, { issueDate: '2026-10-09', dueDate: TODAY });
    const dueYesterday = await create(db, alice, { issueDate: '2026-10-09', dueDate: '2026-10-22' });
    expect((await getInvoice(db, alice, dueToday.id, TODAY)).displayStatus).toBe('pending');
    expect((await getInvoice(db, alice, dueYesterday.id, TODAY)).displayStatus).toBe('overdue');
    expect((await getInvoice(db, alice, dueYesterday.id, '2026-10-21')).displayStatus).toBe('pending');
  });
});

describe('duplicate and recurring', () => {
  it('duplicates as a fresh draft with its own number and link', async () => {
    const inv = await create(db, alice);
    const copy = await duplicateInvoice(db, alice, inv.id, TODAY);
    expect(copy.status).toBe('draft');
    expect(copy.number).not.toBe(inv.number);
    expect(copy.publicToken).not.toBe(inv.publicToken);
    expect(copy.issueDate).toBe(TODAY);
    expect(copy.total).toBe(inv.total);
    expect(copy.items.map((i) => [i.name, i.amount])).toEqual(inv.items.map((i) => [i.name, i.amount]));
  });

  it('generating the next recurring invoice moves the schedule onto the new one, exactly once', async () => {
    const inv = await create(db, alice, { recurEvery: 'Monthly', issueDate: '2026-08-31', dueDate: '2026-09-14' });
    const next = await generateNextRecurring(db, alice, inv.id, TODAY);
    expect(next.issueDate).toBe('2026-09-30'); // 31 Aug + 1 month, clamped
    expect(next.dueDate).toBe('2026-10-14'); // same 14-day term
    expect(next.status).toBe('sent');
    expect(next.recurNext).toBe('2026-10-30');
    expect((await getInvoice(db, alice, inv.id, TODAY)).recurEvery).toBeNull();
    await failsWith(generateNextRecurring(db, alice, inv.id, TODAY), 409);
  });

  it('two simultaneous "generate now" clicks create only one invoice', async () => {
    const u = (await makeUser(db, 'frank')).id;
    const inv = await create(db, u, { recurEvery: 'Monthly' });
    const results = await Promise.allSettled([generateNextRecurring(db, u, inv.id, TODAY), generateNextRecurring(db, u, inv.id, TODAY)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect((await listInvoices(db, u, { ...q }, TODAY)).total).toBe(2);
  });
});

describe('listing', () => {
  it('filters, searches and pages in SQL with an exact total', async () => {
    const u = (await makeUser(db, 'gina')).id;
    for (let i = 0; i < 12; i += 1) {
      await create(db, u, { customer: { name: i % 2 ? 'Odd Co' : 'Even Co', contact: '', email: '', phone: '', address: '', gstin: '' }, issueDate: `2026-09-${String(i + 1).padStart(2, '0')}`, dueDate: `2026-10-${String(i + 1).padStart(2, '0')}` });
    }
    const all = await listInvoices(db, u, { page: 1, pageSize: 5 }, TODAY);
    expect(all.total).toBe(12);
    expect(all.items).toHaveLength(5);
    expect(all.items[0]!.issueDate).toBe('2026-09-12'); // newest first
    const page3 = await listInvoices(db, u, { page: 3, pageSize: 5 }, TODAY);
    expect(page3.items).toHaveLength(2); // 12 = 5 + 5 + 2: no off-by-one at the end
    expect(page3.total).toBe(12);
    expect((await listInvoices(db, u, { page: 4, pageSize: 5 }, TODAY)).items).toHaveLength(0);
    expect((await listInvoices(db, u, { page: 1, pageSize: 50, q: 'odd' }, TODAY)).total).toBe(6);
    expect((await listInvoices(db, u, { page: 1, pageSize: 50, status: 'overdue' }, TODAY)).total).toBe(12); // all due in early Oct
    expect((await listInvoices(db, u, { page: 1, pageSize: 50, status: 'paid' }, TODAY)).total).toBe(0);
    expect((await listInvoices(db, u, { page: 1, pageSize: 50, from: '2026-09-05', to: '2026-09-07' }, TODAY)).total).toBe(3); // both ends inclusive
  });

  it('treats search text literally (no wildcard injection)', async () => {
    const u = (await makeUser(db, 'hank')).id;
    await create(db, u, { customer: { name: '100% Cotton', contact: '', email: '', phone: '', address: '', gstin: '' } });
    await create(db, u, { customer: { name: 'Other', contact: '', email: '', phone: '', address: '', gstin: '' } });
    expect((await listInvoices(db, u, { page: 1, pageSize: 10, q: '%' }, TODAY)).total).toBe(1);
    expect((await listInvoices(db, u, { page: 1, pageSize: 10, q: '_ther' }, TODAY)).total).toBe(0);
  });

  it('the list shows each invoice total, not a row count', async () => {
    const u = (await makeUser(db, 'ivy')).id;
    const inv = await create(db, u);
    const { items } = await listInvoices(db, u, { page: 1, pageSize: 10 }, TODAY);
    expect(items[0]!.total).toBe(inv.total);
  });
});

describe('isolation between accounts', () => {
  it('another account cannot read, edit, change or delete an invoice', async () => {
    const inv = await create(db, alice);
    await failsWith(getInvoice(db, bob, inv.id, TODAY), 404);
    await failsWith(updateInvoice(db, bob, inv.id, invoiceInput(), TODAY), 404);
    await failsWith(changeStatus(db, bob, inv.id, 'paid', undefined, TODAY), 404);
    await failsWith(duplicateInvoice(db, bob, inv.id, TODAY), 404);
    await failsWith(deleteInvoice(db, bob, inv.id), 404);
    expect((await getInvoice(db, alice, inv.id, TODAY)).id).toBe(inv.id);
  });

  it('a customer with invoices cannot be deleted; an unused one can', async () => {
    const used = await create(db, alice, { saveCustomer: true });
    await failsWith(deleteCustomer(db, alice, used.customerId!), 409);
    await failsWith(deleteCustomer(db, bob, used.customerId!), 404);
    await deleteInvoice(db, alice, used.id);
    await deleteCustomer(db, alice, used.customerId!);
  });
});

describe('saving customers', () => {
  it('saving the same customer name again reuses the record (no duplicates, any capitalisation)', async () => {
    const u = (await makeUser(db, 'dedupe')).id;
    const named = (name: string) => ({ name, contact: '', email: '', phone: '', address: '', gstin: '' });
    const a = await create(db, u, { saveCustomer: true, customer: named('Acme Traders') });
    const b = await create(db, u, { saveCustomer: true, customer: named('  acme TRADERS ') });
    const c = await create(db, u, { saveCustomer: true, customer: named('Other Co') });
    expect(b.customerId).toBe(a.customerId);
    expect(c.customerId).not.toBe(a.customerId);
    expect((await listCustomers(db, u, { page: 1, pageSize: 10 })).total).toBe(2);
    // a different account may of course have its own customer with the same name
    const other = (await makeUser(db, 'dedupe2')).id;
    const theirs = await create(db, other, { saveCustomer: true, customer: named('Acme Traders') });
    expect(theirs.customerId).not.toBe(a.customerId);
  });
});

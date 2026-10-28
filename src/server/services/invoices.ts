import crypto from 'node:crypto';
import type { Db, Queryable } from '../db/types';
import { badRequest, conflict, notFound } from '../http/errors';
import { takeNextInvoiceNumber } from '../repositories/business';
import { findCustomerByName, getCustomer, insertCustomer } from '../repositories/customers';
import * as repo from '../repositories/invoices';
import { calculateInvoice } from '@/lib/invoice-math';
import { addDays, daysBetween, nextOccurrence, todayIST, type Recurrence } from '@/lib/dates';
import type { InvoiceDetail, InvoiceListRow, InvoiceStatus, Paged } from '@/types/domain';
import type { InvoiceBody, InvoiceListQuery } from '../validation/schemas';

const newToken = () => crypto.randomBytes(16).toString('base64url');

export async function listInvoices(db: Db, userId: number, q: InvoiceListQuery, today = todayIST()): Promise<Paged<InvoiceListRow>> {
  const { rows, total } = await repo.listInvoices(db, userId, today, q);
  return { items: rows, total, page: q.page, pageSize: q.pageSize };
}

export async function getInvoice(db: Db, userId: number, id: number, today = todayIST()): Promise<InvoiceDetail> {
  const invoice = await repo.getInvoice(db, userId, id, today);
  if (!invoice) throw notFound('Invoice not found');
  return invoice;
}

/** Explicit numbers must be free; otherwise the account's counter is used, skipping any number taken by hand. */
async function allocateNumber(tx: Queryable, userId: number, requested: string | undefined): Promise<string> {
  const wanted = requested?.trim();
  if (wanted) {
    if (await repo.numberExists(tx, userId, wanted)) throw conflict(`Invoice number ${wanted} is already used.`);
    return wanted;
  }
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const { prefix, seq } = await takeNextInvoiceNumber(tx, userId);
    const candidate = `${prefix}-${seq}`;
    if (!(await repo.numberExists(tx, userId, candidate))) return candidate;
  }
  throw conflict('Could not find a free invoice number. Set one manually.');
}

async function resolveCustomer(tx: Queryable, userId: number, body: InvoiceBody): Promise<number | null> {
  if (body.customerId) {
    if (!(await getCustomer(tx, userId, body.customerId))) throw badRequest('That customer does not exist.');
    return body.customerId;
  }
  if (body.saveCustomer) {
    // Saving "the same customer" again links to the existing record instead of piling up duplicates.
    const existing = await findCustomerByName(tx, userId, body.customer.name);
    return (existing ?? (await insertCustomer(tx, userId, body.customer))).id;
  }
  return null;
}

export async function createInvoice(db: Db, userId: number, body: InvoiceBody, today = todayIST()): Promise<InvoiceDetail> {
  const id = await db.transaction(async (tx) => {
    const customerId = await resolveCustomer(tx, userId, body);
    const number = await allocateNumber(tx, userId, body.number);
    const totals = calculateInvoice(body.items, body.taxBp);
    return repo.insertInvoice(
      tx,
      userId,
      {
        customerId, number, token: newToken(), issueDate: body.issueDate, dueDate: body.dueDate, taxBp: body.taxBp,
        status: body.status, paidOn: null, style: body.style,
        recurEvery: body.recurEvery, recurNext: body.recurEvery ? nextOccurrence(body.issueDate, body.recurEvery) : null,
        customer: body.customer, subtotal: totals.subtotal, taxAmount: totals.taxAmount, total: totals.total,
      },
      totals.lines,
    );
  });
  return getInvoice(db, userId, id, today);
}

export async function updateInvoice(db: Db, userId: number, id: number, body: InvoiceBody, today = todayIST()): Promise<InvoiceDetail> {
  await db.transaction(async (tx) => {
    const current = await repo.lockInvoice(tx, userId, id);
    if (!current) throw notFound('Invoice not found');
    const customerId = await resolveCustomer(tx, userId, body);
    const number = body.number?.trim() || current.number;
    if (number !== current.number && (await repo.numberExists(tx, userId, number))) throw conflict(`Invoice number ${number} is already used.`);
    const totals = calculateInvoice(body.items, body.taxBp);
    // A paid invoice stays paid (use the status endpoint to change that); an unpaid one follows the form.
    const status: InvoiceStatus = current.status === 'paid' ? 'paid' : body.status;
    // Keep the existing schedule when the frequency did not change, so editing never resets the next date.
    const recurNext = !body.recurEvery ? null : current.recurEvery === body.recurEvery && current.recurNext ? current.recurNext : nextOccurrence(body.issueDate, body.recurEvery);
    await repo.updateInvoice(
      tx,
      userId,
      id,
      {
        customerId, number, issueDate: body.issueDate, dueDate: body.dueDate, taxBp: body.taxBp, status,
        paidOn: status === 'paid' ? current.paidOn : null, style: body.style, recurEvery: body.recurEvery, recurNext,
        customer: body.customer, subtotal: totals.subtotal, taxAmount: totals.taxAmount, total: totals.total,
      },
      totals.lines,
    );
  });
  return getInvoice(db, userId, id, today);
}

export async function deleteInvoice(db: Db, userId: number, id: number): Promise<void> {
  if (!(await repo.deleteInvoice(db, userId, id))) throw notFound('Invoice not found');
}

/**
 * Allowed moves: draft -> sent, sent -> paid, paid -> sent (undo). A sent or paid invoice never goes back to
 * draft, because the customer may already hold it.
 */
export async function changeStatus(db: Db, userId: number, id: number, target: InvoiceStatus, paidOn: string | undefined, today = todayIST()): Promise<InvoiceDetail> {
  await db.transaction(async (tx) => {
    const current = await repo.lockInvoice(tx, userId, id);
    if (!current) throw notFound('Invoice not found');
    if (target === 'draft' && current.status !== 'draft') throw badRequest('A sent invoice cannot go back to draft.');
    if (target === 'paid') {
      const date = paidOn ?? today;
      if (date < current.issueDate) throw badRequest('The payment date cannot be before the issue date.');
      await repo.setInvoiceStatus(tx, userId, id, 'paid', date);
    } else {
      await repo.setInvoiceStatus(tx, userId, id, target, null);
    }
  });
  return getInvoice(db, userId, id, today);
}

export async function duplicateInvoice(db: Db, userId: number, id: number, today = todayIST()): Promise<InvoiceDetail> {
  const source = await getInvoice(db, userId, id, today);
  const termDays = daysBetween(source.issueDate, source.dueDate);
  return createInvoice(
    db,
    userId,
    {
      customerId: source.customerId, saveCustomer: false, customer: source.customer, issueDate: today, dueDate: addDays(today, termDays),
      taxBp: source.taxBp, status: 'draft', style: source.style, recurEvery: null,
      items: source.items.map((i) => ({ name: i.name, description: i.description, qty: i.qty, rate: i.rate })),
    },
    today,
  );
}

/**
 * Issues the next invoice of a recurring series and moves the schedule onto it (the old invoice stops repeating),
 * atomically, so running it twice can never create two invoices for the same period.
 */
export async function generateNextRecurring(db: Db, userId: number, id: number, today = todayIST()): Promise<InvoiceDetail> {
  const newId = await db.transaction(async (tx) => {
    const current = await repo.lockInvoice(tx, userId, id);
    if (!current) throw notFound('Invoice not found');
    if (!current.recurEvery || !current.recurNext) throw conflict('This invoice is not recurring.');
    const source = await repo.getInvoice(tx, userId, id, today);
    if (!source) throw notFound('Invoice not found');
    const issueDate = current.recurNext;
    const every: Recurrence = current.recurEvery;
    const totals = calculateInvoice(source.items, source.taxBp);
    const number = await allocateNumber(tx, userId, undefined);
    const created = await repo.insertInvoice(
      tx,
      userId,
      {
        customerId: source.customerId, number, token: newToken(), issueDate, dueDate: addDays(issueDate, daysBetween(source.issueDate, source.dueDate)),
        taxBp: source.taxBp, status: 'sent', paidOn: null, style: source.style, recurEvery: every, recurNext: nextOccurrence(issueDate, every),
        customer: source.customer, subtotal: totals.subtotal, taxAmount: totals.taxAmount, total: totals.total,
      },
      totals.lines,
    );
    await repo.clearRecurrence(tx, userId, id);
    return created;
  });
  return getInvoice(db, userId, newId, today);
}

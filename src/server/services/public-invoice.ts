import type { Db } from '../db/types';
import { notFound } from '../http/errors';
import { getBusiness } from '../repositories/business';
import { getInvoiceByToken, markReportedPaid } from '../repositories/invoices';
import { insertAudit } from '../repositories/audit';
import { todayIST } from '@/lib/dates';
import type { PublicInvoice } from '@/types/domain';

const TOKEN = /^[A-Za-z0-9_-]{22,64}$/;

/** What a customer may see through a payment link: that one invoice and the seller's payment details, nothing else. */
export async function getPublicInvoice(db: Db, token: string, today = todayIST()): Promise<PublicInvoice> {
  if (!TOKEN.test(token)) throw notFound('This payment link is not valid.');
  const found = await getInvoiceByToken(db, token, today);
  if (!found) throw notFound('This payment link is not valid.');
  const { userId, ...invoice } = found;
  const business = await getBusiness(db, userId);
  return {
    // The customer's contact details are the seller's business; the link shows only who it is billed to.
    invoice: { ...invoice, customer: { name: invoice.customer.name, contact: invoice.customer.contact, email: '', phone: '', address: '', gstin: invoice.customer.gstin } },
    seller: {
      name: business.name, upi: business.upi, accountName: business.accountName, accountNumber: business.accountNumber, ifsc: business.ifsc,
      phone: business.phone, email: business.email, footer: business.footer, gstin: business.gstin, notes: business.notes, logo: business.logo,
    },
  };
}

export async function reportPaidByCustomer(db: Db, token: string, ip: string): Promise<void> {
  if (!TOKEN.test(token)) throw notFound('This payment link is not valid.');
  const result = await markReportedPaid(db, token);
  if (!result) throw notFound('This payment link is not valid.');
  if (result.changed) await insertAudit(db, { userId: result.userId, actorEmail: '', action: 'invoice.reported_paid', detail: `Invoice ${result.number}`, ip });
}

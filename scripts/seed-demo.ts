import { signInWithGoogle } from '../src/server/auth/session';
import { getDb } from '../src/server/db/client';
import { getEnv } from '../src/server/env';
import { updateBusiness } from '../src/server/services/business';
import { createExpense } from '../src/server/services/expenses';
import { changeStatus, createInvoice } from '../src/server/services/invoices';
import { addDays, todayIST } from '../src/lib/dates';

/**
 * Loads demo data so every screen has something to show: a business owner (dev@example.com, made an admin by
 * ADMIN_EMAILS if you list it) with customers, invoices in every state and expenses, plus a few other accounts
 * for the admin dashboard. Run against an empty database: `npm run db:seed`.
 */
async function main() {
  const db = await getDb();
  const env = getEnv();
  const today = todayIST();
  const admins = [...env.adminEmails, 'dev@example.com'];

  const owner = await signInWithGoogle(db, { sub: 'dev:dev@example.com', email: 'dev@example.com', name: 'Dev Owner', picture: '' }, admins, 'seed');
  await updateBusiness(db, owner.id, {
    name: 'Studio Menon', address: 'MG Road\nKochi, Kerala', email: 'accounts@studiomenon.example', phone: '+91 99999 11111', footer: 'Studio Menon, Kochi, Kerala, India',
    upi: 'studiomenon@upi', accountName: 'Studio Menon', accountNumber: '000123456789', ifsc: 'SBIN0000001', gstin: '32AAAAA0000A1Z5', logo: '',
    template: 'standard', defaultTaxBp: 1800, invoicePrefix: 'SM', notes: [{ label: 'Terms & conditions', body: 'Payment is due within 14 days of the invoice date.' }],
  });

  const customer = (name: string, gstin = '') => ({ name, contact: `Accounts, ${name}`, email: `accounts@${name.toLowerCase().replace(/\W+/g, '')}.example`, phone: '+91 98470 11223', address: 'Kochi, Kerala', gstin });
  const make = async (c: ReturnType<typeof customer>, daysAgo: number, termDays: number, taxBp: number, items: { name: string; qty: number; rate: number }[], paidAfter?: number, recur = false) => {
    const issueDate = addDays(today, -daysAgo);
    const invoice = await createInvoice(db, owner.id, {
      customer: c, saveCustomer: true, issueDate, dueDate: addDays(issueDate, termDays), taxBp, status: 'sent', style: 'standard',
      recurEvery: recur ? 'Monthly' : null, items: items.map((i) => ({ ...i, description: '' })),
    });
    if (paidAfter !== undefined) await changeStatus(db, owner.id, invoice.id, 'paid', addDays(issueDate, paidAfter));
    return invoice;
  };

  const acme = customer('Acme Traders', '32AABCA1234A1Z5');
  const blue = customer('Blue Orchard LLP');
  const cedar = customer('Cedar Labs', '32AABCC9999C1Z1');
  await make(acme, 160, 14, 1800, [{ name: 'Brand identity', qty: 1, rate: 4_200_000 }], 12);
  await make(blue, 130, 14, 1800, [{ name: 'Website, phase 1', qty: 1, rate: 6_800_000 }], 9);
  await make(cedar, 100, 14, 1200, [{ name: 'Packaging design', qty: 3, rate: 950_000 }], 20);
  await make(acme, 70, 14, 1800, [{ name: 'Social templates', qty: 12, rate: 120_000 }], 5);
  await make(blue, 40, 14, 1800, [{ name: 'Retainer, September', qty: 1, rate: 3_500_000 }], 8, true);
  await make(cedar, 31, 14, 500, [{ name: 'Printing', qty: 2, rate: 150_050 }], 3);
  await make(acme, 24, 14, 1800, [{ name: 'Landing page', qty: 1, rate: 1_800_000 }]); // overdue
  await make(blue, 9, 14, 1800, [{ name: 'Retainer, October', qty: 1, rate: 3_500_000 }]); // pending
  await make(cedar, 3, 30, 1800, [{ name: 'Motion graphics', qty: 2, rate: 1_200_000 }]); // pending
  await createInvoice(db, owner.id, { customer: customer('Draft Client'), saveCustomer: false, issueDate: today, dueDate: addDays(today, 14), taxBp: 1800, status: 'draft', style: 'standard', recurEvery: null, items: [{ name: 'Prototype', description: '', qty: 1, rate: 4_000_000 }] });

  for (const [daysAgo, category, name, amount, gst] of [[3, 'Software', 'Design tool subscriptions', 740_000, 133_200], [5, 'Rent', 'Studio rent', 2_200_000, 0], [12, 'Contractors', 'Illustration work', 1_800_000, 324_000], [40, 'Travel', 'Client visit', 300_000, 15_000]] as const) {
    await createExpense(db, owner.id, { date: addDays(today, -daysAgo), category, name, amount, gst });
  }

  // other accounts so the admin dashboard has company
  for (const [n, name] of [[1, 'Priya Nair'], [2, 'Rahul Shetty'], [3, 'Anjali Kurian']] as const) {
    const u = await signInWithGoogle(db, { sub: `seed-${n}`, email: `${name.split(' ')[0]?.toLowerCase()}@example.com`, name, picture: '' }, admins, 'seed');
    const inv = await createInvoice(db, u.id, { customer: customer(`${name.split(' ')[1]} & Co`), saveCustomer: true, issueDate: addDays(today, -10 * n), dueDate: addDays(today, 4 - 10 * n), taxBp: 1800, status: 'sent', style: 'standard', recurEvery: null, items: [{ name: 'Consulting', description: '', qty: n, rate: 2_500_000 }] });
    if (n !== 2) await changeStatus(db, u.id, inv.id, 'paid', addDays(today, -10 * n + 6));
  }
  console.warn('Seeded. Sign in as dev@example.com (development login) to see the demo data.');
  await db.close();
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});

import { z } from 'zod';
import { EXPENSE_CATEGORIES } from '@/types/domain';
import { PAGE_SIZES, INVOICE_STYLES, RECURRENCES } from '@/lib/constants';
import { hasValidQtyPrecision } from '@/lib/invoice-math';
import { isIsoDate, isMonth } from '@/lib/dates';

const text = (max: number) => z.string().trim().max(max);
const requiredText = (max: number) => z.string().trim().min(1, 'Required').max(max);

export const isoDate = z.string().refine(isIsoDate, 'Must be a valid date (YYYY-MM-DD)');
export const monthString = z.string().refine(isMonth, 'Must be a month (YYYY-MM)');
const gstin = z.string().trim().toUpperCase().regex(/^$|^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'Not a valid GSTIN');
const paise = z.number().int().min(0).max(100_000_000_000_00);
const id = z.coerce.number().int().positive();

/* ----- pagination & query strings ------------------------------------------------------------ */

export const pageQuery = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(PAGE_SIZES.max).default(PAGE_SIZES.default),
});

/** Query params arrive as strings, and an absent or empty param means "no filter". */
const optionalParam = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === '' || v === null ? undefined : v), schema.optional());

export const invoiceListQuery = pageQuery.extend({
  status: optionalParam(z.enum(['draft', 'pending', 'overdue', 'paid'])),
  q: optionalParam(z.string().trim().max(100)),
  from: optionalParam(isoDate),
  to: optionalParam(isoDate),
  customerId: optionalParam(id),
});

export const customerListQuery = pageQuery.extend({ q: optionalParam(z.string().trim().max(100)) });
export const expenseListQuery = pageQuery.extend({ month: optionalParam(monthString) });

export const reportQuery = pageQuery.extend({
  preset: z.enum(['daily', 'weekly', 'monthly', 'custom', 'all']).default('monthly'),
  from: optionalParam(isoDate),
  to: optionalParam(isoDate),
});

export const gstQuery = z.object({ month: optionalParam(monthString) });

export const customerLeaderboardQuery = z.object({
  metric: z.enum(['collected', 'billed', 'fastest']).default('collected'),
  from: optionalParam(isoDate),
  to: optionalParam(isoDate),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export const accountLeaderboardQuery = customerLeaderboardQuery.omit({ metric: true }).extend({
  metric: z.enum(['collected', 'billed']).default('collected'),
});

export const adminUserListQuery = pageQuery.extend({
  q: optionalParam(z.string().trim().max(100)),
  sort: z.enum(['joined', 'lastLogin', 'name']).default('joined'),
});

export const activityQuery = z.object({ limit: z.coerce.number().int().min(1).max(200).default(50) });

/* ----- request bodies ------------------------------------------------------------------------ */

export const googleLoginBody = z.object({ credential: z.string().min(20).max(4096) });

export const customerBody = z.object({
  name: requiredText(200),
  contact: text(200).default(''),
  email: text(200).default(''),
  phone: text(50).default(''),
  address: text(1000).default(''),
  gstin: gstin.default(''),
});

const lineItem = z.object({
  name: requiredText(300),
  description: text(1000).default(''),
  qty: z.number().positive().max(1_000_000).refine(hasValidQtyPrecision, 'At most 3 decimal places'),
  rate: paise,
});

export const invoiceBody = z
  .object({
    number: text(60).optional(),
    customerId: id.nullable().optional(),
    saveCustomer: z.boolean().default(false),
    customer: customerBody,
    issueDate: isoDate,
    dueDate: isoDate,
    taxBp: z.number().int().min(0).max(10_000),
    status: z.enum(['draft', 'sent']).default('sent'),
    style: z.enum(INVOICE_STYLES).default('standard'),
    recurEvery: z.enum(RECURRENCES).nullable().default(null),
    items: z.array(lineItem).min(1, 'Add at least one item').max(200),
  })
  .refine((v) => v.dueDate >= v.issueDate, { message: 'Due date cannot be before the issue date', path: ['dueDate'] });

export const calculationBody = z.object({
  taxBp: z.number().int().min(0).max(10_000),
  items: z.array(z.object({ qty: z.number().positive().max(1_000_000).refine(hasValidQtyPrecision), rate: paise })).max(200),
});

export const invoiceStatusBody = z.object({
  status: z.enum(['draft', 'sent', 'paid']),
  paidOn: isoDate.optional(),
});

export const expenseBody = z.object({
  date: isoDate,
  category: z.enum(EXPENSE_CATEGORIES),
  name: text(300).default(''),
  amount: paise.refine((n) => n > 0, 'Must be more than zero'),
  gst: paise.default(0),
});

export const businessBody = z.object({
  name: text(200),
  address: text(1000),
  email: text(200),
  phone: text(50),
  footer: text(1000),
  upi: text(100),
  accountName: text(200),
  accountNumber: text(50),
  ifsc: text(20),
  gstin,
  logo: z.string().max(400_000).refine((v) => v === '' || /^data:image\/(png|jpe?g|webp|gif);base64,/.test(v), 'Logo must be a PNG, JPEG, WebP or GIF image'),
  template: z.enum(INVOICE_STYLES),
  defaultTaxBp: z.number().int().min(0).max(10_000),
  invoicePrefix: requiredText(20),
  notes: z.array(z.object({ label: text(200), body: text(5000) })).max(20),
});

export const filingBody = z.object({
  period: monthString,
  type: z.enum(['GSTR-1', 'GSTR-3B']),
  filed: z.boolean(),
});

export const adminUserPatch = z
  .object({ role: z.enum(['user', 'admin']).optional(), status: z.enum(['active', 'suspended']).optional() })
  .refine((v) => v.role !== undefined || v.status !== undefined, 'Nothing to update');

export type InvoiceBody = z.infer<typeof invoiceBody>;
export type CustomerBody = z.infer<typeof customerBody>;
export type ExpenseBody = z.infer<typeof expenseBody>;
export type BusinessBody = z.infer<typeof businessBody>;
export type InvoiceListQuery = z.infer<typeof invoiceListQuery>;
export const idParam = id;

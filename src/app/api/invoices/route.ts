import { created, route } from '@/server/http/handler';
import { createInvoice, listInvoices } from '@/server/services/invoices';
import { invoiceBody, invoiceListQuery } from '@/server/validation/schemas';

export const runtime = 'nodejs';

export const GET = route({ query: invoiceListQuery }, ({ db, user, query }) => listInvoices(db, user.id, query));

export const POST = route({ body: invoiceBody }, async ({ db, user, body }) => created(await createInvoice(db, user.id, body)));

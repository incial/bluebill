import { route } from '@/server/http/handler';
import { deleteInvoice, getInvoice, updateInvoice } from '@/server/services/invoices';
import { invoiceBody } from '@/server/validation/schemas';
import { z } from 'zod';
import { idParam } from '@/server/validation/schemas';

export const runtime = 'nodejs';
const params = z.object({ id: idParam });

export const GET = route({ params }, ({ db, user, params: p }) => getInvoice(db, user.id, p.id));

export const PUT = route({ params, body: invoiceBody }, ({ db, user, params: p, body }) => updateInvoice(db, user.id, p.id, body));

export const DELETE = route({ params }, async ({ db, user, params: p }) => {
  await deleteInvoice(db, user.id, p.id);
  return { ok: true };
});

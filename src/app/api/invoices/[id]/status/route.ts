import { z } from 'zod';
import { route } from '@/server/http/handler';
import { changeStatus } from '@/server/services/invoices';
import { idParam, invoiceStatusBody } from '@/server/validation/schemas';

export const runtime = 'nodejs';

export const POST = route({ params: z.object({ id: idParam }), body: invoiceStatusBody }, ({ db, user, params, body }) =>
  changeStatus(db, user.id, params.id, body.status, body.paidOn),
);

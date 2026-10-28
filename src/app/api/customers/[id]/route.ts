import { z } from 'zod';
import { route } from '@/server/http/handler';
import { deleteCustomer, getCustomer, updateCustomer } from '@/server/services/customers';
import { customerBody, idParam } from '@/server/validation/schemas';

export const runtime = 'nodejs';
const params = z.object({ id: idParam });

export const GET = route({ params }, ({ db, user, params: p }) => getCustomer(db, user.id, p.id));

export const PUT = route({ params, body: customerBody }, ({ db, user, params: p, body }) => updateCustomer(db, user.id, p.id, body));

export const DELETE = route({ params }, async ({ db, user, params: p }) => {
  await deleteCustomer(db, user.id, p.id);
  return { ok: true };
});

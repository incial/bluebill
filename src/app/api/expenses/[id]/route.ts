import { z } from 'zod';
import { route } from '@/server/http/handler';
import { deleteExpense, updateExpense } from '@/server/services/expenses';
import { expenseBody, idParam } from '@/server/validation/schemas';

export const runtime = 'nodejs';
const params = z.object({ id: idParam });

export const PUT = route({ params, body: expenseBody }, ({ db, user, params: p, body }) => updateExpense(db, user.id, p.id, body));

export const DELETE = route({ params }, async ({ db, user, params: p }) => {
  await deleteExpense(db, user.id, p.id);
  return { ok: true };
});

import { created, route } from '@/server/http/handler';
import { createExpense, listExpenses } from '@/server/services/expenses';
import { expenseBody, expenseListQuery } from '@/server/validation/schemas';

export const runtime = 'nodejs';

export const GET = route({ query: expenseListQuery }, ({ db, user, query }) => listExpenses(db, user.id, query));

export const POST = route({ body: expenseBody }, async ({ db, user, body }) => created(await createExpense(db, user.id, body)));

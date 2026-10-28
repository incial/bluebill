import { created, route } from '@/server/http/handler';
import { createCustomer, listCustomers } from '@/server/services/customers';
import { customerBody, customerListQuery } from '@/server/validation/schemas';

export const runtime = 'nodejs';

export const GET = route({ query: customerListQuery }, ({ db, user, query }) => listCustomers(db, user.id, query));

export const POST = route({ body: customerBody }, async ({ db, user, body }) => created(await createCustomer(db, user.id, body)));

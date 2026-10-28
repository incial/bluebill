import { route } from '@/server/http/handler';
import { calculate } from '@/server/services/calculations';
import { calculationBody } from '@/server/validation/schemas';

export const runtime = 'nodejs';

/** Pure calculation, no database access: the totals the invoice form shows are the totals that will be saved. */
export const POST = route({ body: calculationBody }, async ({ body }) => calculate(body));

import { z } from 'zod';
import { created, route } from '@/server/http/handler';
import { duplicateInvoice } from '@/server/services/invoices';
import { idParam } from '@/server/validation/schemas';

export const runtime = 'nodejs';

export const POST = route({ params: z.object({ id: idParam }) }, async ({ db, user, params }) => created(await duplicateInvoice(db, user.id, params.id)));

import { z } from 'zod';
import { route } from '@/server/http/handler';
import { getPublicInvoice } from '@/server/services/public-invoice';

export const runtime = 'nodejs';

export const GET = route({ access: 'public', limit: 'public', params: z.object({ token: z.string().max(100) }) }, ({ db, params }) =>
  getPublicInvoice(db, params.token),
);

import { z } from 'zod';
import { route } from '@/server/http/handler';
import { reportPaidByCustomer } from '@/server/services/public-invoice';

export const runtime = 'nodejs';

export const POST = route({ access: 'public', limit: 'public', params: z.object({ token: z.string().max(100) }) }, async ({ db, params, ip }) => {
  await reportPaidByCustomer(db, params.token, ip);
  return { ok: true };
});

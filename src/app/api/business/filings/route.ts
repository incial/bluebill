import { route } from '@/server/http/handler';
import { setFiling } from '@/server/services/business';
import { filingBody } from '@/server/validation/schemas';

export const runtime = 'nodejs';

export const PUT = route({ body: filingBody }, async ({ db, user, body }) => {
  await setFiling(db, user.id, body);
  return { ok: true };
});

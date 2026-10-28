import { endSession } from '@/server/auth/session';
import { clearedSessionCookie, route } from '@/server/http/handler';

export const runtime = 'nodejs';

export const POST = route({ access: 'public' }, async ({ db, token }) => {
  await endSession(db, token);
  return Response.json({ ok: true }, { headers: { 'Set-Cookie': clearedSessionCookie() } });
});

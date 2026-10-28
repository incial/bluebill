import { startSession, signInWithGoogle } from '@/server/auth/session';
import { getDb } from '@/server/db/client';
import { getEnv } from '@/server/env';
import { clientIp, sessionCookie } from '@/server/http/handler';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Development-only sign-in without Google: GET /api/dev/login?email=me@example.com&next=/dashboard.
 * It needs ALLOW_DEV_LOGIN=1 and answers 404 in production builds no matter what.
 */
export async function GET(req: Request): Promise<Response> {
  const env = getEnv();
  if (!env.allowDevLogin) return new Response('Not found', { status: 404 });
  const url = new URL(req.url);
  const email = (url.searchParams.get('email') ?? 'dev@example.com').toLowerCase();
  const next = url.searchParams.get('next') ?? '/dashboard';
  const db = await getDb();
  const ip = clientIp(req);
  const user = await signInWithGoogle(db, { sub: `dev:${email}`, email, name: email.split('@')[0] ?? 'Dev', picture: '' }, env.adminEmails, ip);
  const { token, maxAgeSeconds } = await startSession(db, user, 'dev-login', env.sessionDays, ip);
  return new Response(null, {
    status: 302,
    headers: { Location: next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard', 'Set-Cookie': sessionCookie(token, maxAgeSeconds) },
  });
}

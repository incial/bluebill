import { getGoogleVerifier } from '@/server/auth/verifier';
import { getEnv } from '@/server/env';
import { route, sessionCookie } from '@/server/http/handler';
import { googleLogin } from '@/server/services/auth';
import { googleLoginBody } from '@/server/validation/schemas';

export const runtime = 'nodejs';

export const POST = route({ access: 'public', limit: 'auth', body: googleLoginBody }, async ({ db, body, req, ip }) => {
  const env = getEnv();
  const { user, token, maxAgeSeconds } = await googleLogin(db, getGoogleVerifier(), {
    credential: body.credential,
    adminEmails: env.adminEmails,
    userAgent: req.headers.get('user-agent') ?? '',
    ip,
    sessionDays: env.sessionDays,
  });
  return Response.json(
    { user: { id: user.id, email: user.email, name: user.name, picture: user.picture, role: user.role } },
    { headers: { 'Set-Cookie': sessionCookie(token, maxAgeSeconds) } },
  );
});

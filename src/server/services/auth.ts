import type { Db } from '../db/types';
import type { GoogleVerifier } from '../auth/google';
import { startSession, signInWithGoogle } from '../auth/session';
import { forbidden } from '../http/errors';
import { insertAudit } from '../repositories/audit';
import type { SessionUser } from '@/types/domain';

/** Verifies the Google credential, signs the person in (creating the account on first visit) and opens a session. */
export async function googleLogin(
  db: Db,
  verify: GoogleVerifier,
  input: { credential: string; adminEmails: readonly string[]; userAgent: string; ip: string; sessionDays: number },
): Promise<{ user: SessionUser; token: string; maxAgeSeconds: number }> {
  const profile = await verify(input.credential);
  const user = await signInWithGoogle(db, profile, input.adminEmails, input.ip);
  if (user.status !== 'active') {
    await insertAudit(db, { userId: user.id, actorEmail: user.email, action: 'login.blocked', detail: 'suspended', ip: input.ip });
    throw forbidden('This account has been suspended. Contact the administrator.');
  }
  const session = await startSession(db, user, input.userAgent, input.sessionDays, input.ip);
  return { user, ...session };
}

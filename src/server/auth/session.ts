import crypto from 'node:crypto';
import type { Db } from '../db/types';
import { conflict } from '../http/errors';
import { insertAudit } from '../repositories/audit';
import { deleteSession, findSessionUser, insertSession, purgeExpiredSessions } from '../repositories/sessions';
import { emailTaken, findUserBySub, insertUser, touchLogin } from '../repositories/users';
import type { SessionUser } from '@/types/domain';
import type { GoogleProfile } from './google';

export const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

export function readCookie(header: string | null | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** Finds or creates the account for a verified Google identity. ADMIN_EMAILS entries are always admins. */
export async function signInWithGoogle(db: Db, profile: GoogleProfile, adminEmails: readonly string[], ip: string): Promise<SessionUser> {
  const isRootAdmin = adminEmails.includes(profile.email);
  return db.transaction(async (tx) => {
    const existing = await findUserBySub(tx, profile.sub);
    if (existing) {
      return touchLogin(tx, existing.id, { email: profile.email, name: profile.name, picture: profile.picture, role: isRootAdmin ? 'admin' : existing.role });
    }
    if (await emailTaken(tx, profile.email)) throw conflict('That email is already registered to a different Google account.');
    const user = await insertUser(tx, { ...profile, role: isRootAdmin ? 'admin' : 'user' });
    await insertAudit(tx, { userId: user.id, actorEmail: user.email, action: 'user.signup', ip });
    return user;
  });
}

export async function startSession(db: Db, user: SessionUser, userAgent: string, days: number, ip: string): Promise<{ token: string; maxAgeSeconds: number }> {
  const token = crypto.randomBytes(32).toString('base64url');
  const maxAgeSeconds = days * 86_400;
  await purgeExpiredSessions(db);
  await insertSession(db, user.id, hashToken(token), userAgent.slice(0, 300), new Date(Date.now() + maxAgeSeconds * 1000));
  await insertAudit(db, { userId: user.id, actorEmail: user.email, action: 'login', ip });
  return { token, maxAgeSeconds };
}

/** The signed-in, active user for a session token, or null. Suspended accounts never resolve. */
export async function userForToken(db: Db, token: string | null): Promise<SessionUser | null> {
  if (!token || token.length > 200) return null;
  const user = await findSessionUser(db, hashToken(token));
  return user && user.status === 'active' ? user : null;
}

export const endSession = (db: Db, token: string | null) => (token ? deleteSession(db, hashToken(token)) : Promise.resolve([]));

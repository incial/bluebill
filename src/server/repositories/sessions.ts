import type { Queryable } from '../db/types';
import { queryMaybe } from '../db/types';
import type { SessionUser } from '@/types/domain';

export const insertSession = (q: Queryable, userId: number, tokenHash: string, userAgent: string, expiresAt: Date) =>
  q.query('INSERT INTO sessions (user_id, token_hash, user_agent, expires_at) VALUES ($1, $2, $3, $4)', [userId, tokenHash, userAgent, expiresAt]);

export const purgeExpiredSessions = (q: Queryable) => q.query('DELETE FROM sessions WHERE expires_at < now()');

export const findSessionUser = (q: Queryable, tokenHash: string) =>
  queryMaybe<SessionUser>(
    q,
    `SELECT u.id, u.email, u.name, u.picture, u.role, u.status
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [tokenHash],
  );

export const deleteSession = (q: Queryable, tokenHash: string) => q.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
export const deleteUserSessions = (q: Queryable, userId: number) => q.query('DELETE FROM sessions WHERE user_id = $1', [userId]);

export async function countActiveSessions(q: Queryable, userId: number): Promise<number> {
  const rows = await q.query<{ n: number }>('SELECT COUNT(*) AS n FROM sessions WHERE user_id = $1 AND expires_at > now()', [userId]);
  return rows[0]?.n ?? 0;
}

import type { Queryable } from '../db/types';
import type { AuditEntry } from '@/types/domain';

export const insertAudit = (q: Queryable, e: { userId: number | null; actorEmail: string; action: string; detail?: string; ip?: string }) =>
  q.query('INSERT INTO audit_log (user_id, actor_email, action, detail, ip) VALUES ($1, $2, $3, $4, $5)', [
    e.userId,
    e.actorEmail,
    e.action,
    (e.detail ?? '').slice(0, 500),
    e.ip ?? '',
  ]);

export const listAudit = (q: Queryable, limit: number) =>
  q.query<AuditEntry>(
    `SELECT id, user_id AS "userId", actor_email AS actor, action, detail, created_at AS "createdAt"
     FROM audit_log ORDER BY created_at DESC, id DESC LIMIT $1`,
    [limit],
  );

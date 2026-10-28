import type { Db } from '../db/types';
import { badRequest, notFound } from '../http/errors';
import { listAudit, insertAudit } from '../repositories/audit';
import { countActiveSessions, deleteUserSessions } from '../repositories/sessions';
import { adminStats, findUserById, listUsersPage, setRoleAndStatus } from '../repositories/users';
import { listInvoices } from '../repositories/invoices';
import { getBusiness } from '../repositories/business';
import { todayIST } from '@/lib/dates';
import type { AdminUserRow, Paged, SessionUser } from '@/types/domain';

export const getStats = (db: Db) => adminStats(db);

export async function listUsers(db: Db, q: { q?: string | undefined; sort: 'joined' | 'lastLogin' | 'name'; page: number; pageSize: number }): Promise<Paged<AdminUserRow>> {
  const { rows, total } = await listUsersPage(db, { search: q.q, sort: q.sort, page: q.page, pageSize: q.pageSize });
  return { items: rows, total, page: q.page, pageSize: q.pageSize };
}

export async function getUserDetail(db: Db, id: number, today = todayIST()) {
  const user = await findUserById(db, id);
  if (!user) throw notFound('User not found');
  const [business, invoices, sessions] = await Promise.all([
    getBusiness(db, id),
    listInvoices(db, id, today, { page: 1, pageSize: 50 }),
    countActiveSessions(db, id),
  ]);
  return { user, businessName: business.name, activeSessions: sessions, invoices: invoices.rows, invoiceTotal: invoices.total };
}

export const getActivity = (db: Db, limit: number) => listAudit(db, limit);

/**
 * Role and status changes. An admin cannot edit their own account (so the last admin can never lock themselves
 * out), and ADMIN_EMAILS accounts are permanent admins.
 */
export async function updateUser(
  db: Db,
  actor: SessionUser,
  targetId: number,
  patch: { role?: 'user' | 'admin' | undefined; status?: 'active' | 'suspended' | undefined },
  rootAdminEmails: readonly string[],
  ip: string,
): Promise<{ id: number; role: 'user' | 'admin'; status: 'active' | 'suspended' }> {
  if (targetId === actor.id) throw badRequest("You can't change your own role or status.");
  return db.transaction(async (tx) => {
    const target = await findUserById(tx, targetId);
    if (!target) throw notFound('User not found');
    const role = patch.role ?? target.role;
    const status = patch.status ?? target.status;
    if (rootAdminEmails.includes(target.email) && (role !== 'admin' || status !== 'active')) {
      throw badRequest('This account is listed in ADMIN_EMAILS. Remove it from the server configuration first.');
    }
    await setRoleAndStatus(tx, targetId, role, status);
    if (status === 'suspended') await deleteUserSessions(tx, targetId);
    if (role !== target.role) await insertAudit(tx, { userId: actor.id, actorEmail: actor.email, action: 'admin.role', detail: `${target.email}: ${target.role} -> ${role}`, ip });
    if (status !== target.status) await insertAudit(tx, { userId: actor.id, actorEmail: actor.email, action: 'admin.status', detail: `${target.email}: ${target.status} -> ${status}`, ip });
    return { id: targetId, role, status };
  });
}

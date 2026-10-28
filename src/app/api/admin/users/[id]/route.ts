import { z } from 'zod';
import { getEnv } from '@/server/env';
import { route } from '@/server/http/handler';
import { getUserDetail, updateUser } from '@/server/services/admin';
import { adminUserPatch, idParam } from '@/server/validation/schemas';

export const runtime = 'nodejs';
const params = z.object({ id: idParam });

export const GET = route({ access: 'admin', params }, ({ db, params: p }) => getUserDetail(db, p.id));

export const PATCH = route({ access: 'admin', params, body: adminUserPatch }, ({ db, user, params: p, body, ip }) =>
  updateUser(db, user, p.id, body, getEnv().adminEmails, ip),
);

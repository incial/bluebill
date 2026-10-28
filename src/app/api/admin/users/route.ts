import { route } from '@/server/http/handler';
import { listUsers } from '@/server/services/admin';
import { adminUserListQuery } from '@/server/validation/schemas';

export const runtime = 'nodejs';

export const GET = route({ access: 'admin', query: adminUserListQuery }, ({ db, query }) => listUsers(db, query));

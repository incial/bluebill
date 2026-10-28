import { route } from '@/server/http/handler';
import { getGst } from '@/server/services/analytics';
import { gstQuery } from '@/server/validation/schemas';

export const runtime = 'nodejs';

export const GET = route({ query: gstQuery }, ({ db, user, query }) => getGst(db, user.id, query.month));

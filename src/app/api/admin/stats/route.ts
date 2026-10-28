import { route } from '@/server/http/handler';
import { getStats } from '@/server/services/admin';

export const runtime = 'nodejs';

export const GET = route({ access: 'admin' }, async ({ db }) => ({ stats: await getStats(db) }));

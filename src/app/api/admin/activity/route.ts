import { route } from '@/server/http/handler';
import { getActivity } from '@/server/services/admin';
import { activityQuery } from '@/server/validation/schemas';

export const runtime = 'nodejs';

export const GET = route({ access: 'admin', query: activityQuery }, async ({ db, query }) => ({ activity: await getActivity(db, query.limit) }));

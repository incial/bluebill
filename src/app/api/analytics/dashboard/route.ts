import { route } from '@/server/http/handler';
import { getDashboard } from '@/server/services/analytics';

export const runtime = 'nodejs';

export const GET = route({}, ({ db, user }) => getDashboard(db, user.id));

import { route } from '@/server/http/handler';
import { getReport } from '@/server/services/reports';
import { reportQuery } from '@/server/validation/schemas';

export const runtime = 'nodejs';

export const GET = route({ query: reportQuery }, ({ db, user, query }) => getReport(db, user.id, query));

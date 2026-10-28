import { route } from '@/server/http/handler';
import { getBusiness, updateBusiness } from '@/server/services/business';
import { businessBody } from '@/server/validation/schemas';

export const runtime = 'nodejs';

export const GET = route({}, ({ db, user }) => getBusiness(db, user.id));

export const PUT = route({ body: businessBody }, ({ db, user, body }) => updateBusiness(db, user.id, body));

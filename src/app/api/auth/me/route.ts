import { route } from '@/server/http/handler';

export const runtime = 'nodejs';

export const GET = route({}, async ({ user }) => ({ user }));

import { getDb } from '@/server/db/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Liveness plus a real database round trip, for load balancers and uptime monitors. */
export async function GET(): Promise<Response> {
  try {
    const db = await getDb();
    await db.query('SELECT 1');
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false }, { status: 503 });
  }
}

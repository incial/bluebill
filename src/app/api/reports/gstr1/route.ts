import { z } from 'zod';
import { route } from '@/server/http/handler';
import { exportGstr1Csv } from '@/server/services/reports';
import { monthString } from '@/server/validation/schemas';

export const runtime = 'nodejs';

export const GET = route({ query: z.object({ month: monthString }) }, async ({ db, user, query }) => {
  const { filename, csv } = await exportGstr1Csv(db, user.id, query.month);
  return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${filename}"`, 'Cache-Control': 'no-store' } });
});

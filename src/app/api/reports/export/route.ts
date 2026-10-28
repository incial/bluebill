import { route } from '@/server/http/handler';
import { exportReportCsv } from '@/server/services/reports';
import { reportQuery } from '@/server/validation/schemas';

export const runtime = 'nodejs';

export const GET = route({ query: reportQuery.pick({ preset: true, from: true, to: true }) }, async ({ db, user, query }) => {
  const { filename, csv } = await exportReportCsv(db, user.id, query);
  return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${filename}"`, 'Cache-Control': 'no-store' } });
});

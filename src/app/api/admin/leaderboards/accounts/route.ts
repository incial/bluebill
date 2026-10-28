import { route } from '@/server/http/handler';
import { accountLeaderboard } from '@/server/services/leaderboards';
import { accountLeaderboardQuery } from '@/server/validation/schemas';

export const runtime = 'nodejs';

export const GET = route({ access: 'admin', query: accountLeaderboardQuery }, async ({ db, query }) => ({
  metric: query.metric,
  leaders: await accountLeaderboard(db, query),
}));

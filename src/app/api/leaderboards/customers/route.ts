import { route } from '@/server/http/handler';
import { customerLeaderboard } from '@/server/services/leaderboards';
import { customerLeaderboardQuery } from '@/server/validation/schemas';

export const runtime = 'nodejs';

export const GET = route({ query: customerLeaderboardQuery }, async ({ db, user, query }) => ({
  metric: query.metric,
  leaders: await customerLeaderboard(db, user.id, query),
}));

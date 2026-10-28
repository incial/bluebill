import type { Db } from '../db/types';
import { badRequest } from '../http/errors';
import * as repo from '../repositories/leaderboards';
import { startOfMonth, todayIST } from '@/lib/dates';
import type { AccountLeader, CustomerLeader, LeaderboardMetric } from '@/types/domain';

interface Query {
  from?: string | undefined;
  to?: string | undefined;
  limit: number;
}

function range(q: Query, today: string): { from: string; to: string } {
  const from = q.from ?? `${today.slice(0, 4)}-01-01`; // default: this calendar year
  const to = q.to ?? today;
  if (from > to) throw badRequest('The start date must be on or before the end date.');
  return { from, to };
}

export function customerLeaderboard(db: Db, userId: number, q: Query & { metric: LeaderboardMetric }, today = todayIST()): Promise<CustomerLeader[]> {
  const r = range(q, today);
  return repo.customerLeaderboard(db, userId, q.metric, r.from, r.to, q.limit);
}

export function accountLeaderboard(db: Db, q: Query & { metric: 'collected' | 'billed' }, today = todayIST()): Promise<AccountLeader[]> {
  const r = range({ ...q, from: q.from ?? startOfMonth(today) }, today); // default: this month
  return repo.accountLeaderboard(db, q.metric, r.from, r.to, q.limit);
}

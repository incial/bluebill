import type { Db } from '../db/types';
import * as repo from '../repositories/business';
import type { BusinessProfile } from '@/types/domain';
import type { BusinessBody } from '../validation/schemas';

export const getBusiness = (db: Db, userId: number) => repo.getBusiness(db, userId);

export async function updateBusiness(db: Db, userId: number, body: BusinessBody): Promise<BusinessProfile> {
  return db.transaction(async (tx) => {
    await repo.updateBusiness(tx, userId, body);
    return repo.getBusiness(tx, userId);
  });
}

export async function setFiling(db: Db, userId: number, input: { period: string; type: 'GSTR-1' | 'GSTR-3B'; filed: boolean }): Promise<void> {
  await repo.setFiling(db, userId, input.period, input.type, input.filed);
}

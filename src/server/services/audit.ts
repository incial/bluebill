import type { Queryable } from '../db/types';
import { insertAudit } from '../repositories/audit';

export const recordAudit = (q: Queryable, e: Parameters<typeof insertAudit>[1]) => insertAudit(q, e);

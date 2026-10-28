import { getEnv } from '../env';
import { migrate } from './migrate';
import { createPgDb } from './pg-driver';
import { createPgliteDb } from './pglite-driver';
import type { Db } from './types';

const globalForDb = globalThis as unknown as { __bluebillDb?: Promise<Db> };

async function open(): Promise<Db> {
  const env = getEnv();
  const db = env.databaseUrl ? await createPgDb(env.databaseUrl) : await createPgliteDb(env.dataDir);
  await migrate(db);
  return db;
}

/** One connection pool per server process, created on first use (never at import or build time). */
export function getDb(): Promise<Db> {
  if (!globalForDb.__bluebillDb) {
    globalForDb.__bluebillDb = open().catch((error: unknown) => {
      globalForDb.__bluebillDb = undefined;
      throw error;
    });
  }
  return globalForDb.__bluebillDb;
}

/** Fresh isolated in-memory Postgres with the schema applied. For tests and scripts. */
export async function createMemoryDb(): Promise<Db> {
  const db = await createPgliteDb(null);
  await migrate(db);
  return db;
}

/** Test seam: make the app use this database for the current process. */
export function setDbForTests(db: Db | null): void {
  globalForDb.__bluebillDb = db ? Promise.resolve(db) : undefined;
}

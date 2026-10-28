import fs from 'node:fs';
import type { Db, Queryable, SqlParam } from './types';

type Parsers = Record<number, (value: string) => unknown>;

/**
 * Embedded PostgreSQL (WASM). Real Postgres semantics with zero setup: used for development, tests and
 * small single-server deployments. Pass `null` for an in-memory database.
 */
export async function createPgliteDb(dataDir: string | null): Promise<Db> {
  const { PGlite, types } = await import('@electric-sql/pglite');
  // Same value mapping as the pg driver: int8/numeric -> number, date -> 'YYYY-MM-DD', timestamptz -> ISO string.
  const parsers: Parsers = {
    [types.INT8]: (v) => Number(v),
    [types.NUMERIC]: (v) => Number(v),
    [types.DATE]: (v) => v,
    [types.TIMESTAMPTZ]: (v) => new Date(v).toISOString(),
  };
  // PGlite will not create missing parent folders itself (the default ./data/pglite would fail on a fresh checkout).
  if (dataDir) fs.mkdirSync(dataDir, { recursive: true });
  const client = new PGlite(dataDir ?? undefined);
  await client.waitReady;

  const wrap = (target: {
    query: (sql: string, params: unknown[], options: { parsers: Parsers }) => Promise<{ rows: unknown[] }>;
    exec: (sql: string) => Promise<unknown>;
  }): Queryable => ({
    async query<T>(sql: string, params: readonly SqlParam[] = []) {
      const result = await target.query(sql, params as unknown[], { parsers });
      return result.rows as T[];
    },
    async exec(sql: string) {
      await target.exec(sql);
    },
  });

  return {
    kind: 'pglite',
    ...wrap(client),
    transaction: (fn) => client.transaction((tx) => fn(wrap(tx))),
    close: () => client.close(),
  };
}

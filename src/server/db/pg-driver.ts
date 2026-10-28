import type { Db, Queryable, Row, SqlParam } from './types';

/** int8 and numeric arrive as JS numbers (all money is whole paise, well inside 2^53); dates stay 'YYYY-MM-DD' strings. */
const OVERRIDES: Record<number, (value: string) => unknown> = {
  20: (v) => Number(v),
  1700: (v) => Number(v),
  1082: (v) => v,
  1184: (v) => new Date(v).toISOString(),
};

export async function createPgDb(connectionString: string): Promise<Db> {
  const pg = (await import('pg')).default;
  const pool = new pg.Pool({
    connectionString,
    max: 10,
    types: { getTypeParser: ((oid: number, format?: string) => OVERRIDES[oid] ?? pg.types.getTypeParser(oid, format as 'text')) as typeof pg.types.getTypeParser },
  });

  const wrap = (client: { query: (sql: string, params?: unknown[]) => Promise<{ rows: Row[] }> }): Queryable => ({
    async query<T>(sql: string, params: readonly SqlParam[] = []) {
      const result = await client.query(sql, params as unknown[]);
      return result.rows as T[];
    },
    async exec(sql: string) {
      await client.query(sql);
    },
  });

  return {
    kind: 'pg',
    ...wrap(pool),
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn(wrap(client));
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

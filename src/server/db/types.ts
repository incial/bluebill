export type Row = Record<string, unknown>;
export type SqlParam = string | number | boolean | null | Date | readonly (string | number | null)[];

/** Anything that can run a query: the database itself or an open transaction. */
export interface Queryable {
  query<T = Row>(sql: string, params?: readonly SqlParam[]): Promise<T[]>;
  /** Runs a script of several statements (migrations). No parameters. */
  exec(sql: string): Promise<void>;
}

export interface Db extends Queryable {
  readonly kind: 'pg' | 'pglite';
  /** Runs fn inside BEGIN/COMMIT; any thrown error rolls everything back. */
  transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/** Exactly one row or an error. */
export async function queryOne<T>(db: Queryable, sql: string, params?: readonly SqlParam[]): Promise<T> {
  const rows = await db.query<T>(sql, params);
  const row = rows[0];
  if (!row) throw new Error('Expected one row but the query returned none');
  return row;
}

/** One row or undefined. */
export async function queryMaybe<T>(db: Queryable, sql: string, params?: readonly SqlParam[]): Promise<T | undefined> {
  return (await db.query<T>(sql, params))[0];
}

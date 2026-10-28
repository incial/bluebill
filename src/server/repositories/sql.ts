import type { SqlParam } from '../db/types';

/** Escapes LIKE wildcards so user input is matched literally. Use with ESCAPE '\\' (the Postgres default). */
export function likePattern(input: string): string {
  return `%${input.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** Collects parameters and returns their $n placeholders, so dynamic filters stay parameterised. */
export class Params {
  private readonly values: SqlParam[] = [];
  add(value: SqlParam): string {
    this.values.push(value);
    return `$${this.values.length}`;
  }
  get list(): readonly SqlParam[] {
    return this.values;
  }
}

export const pageOffset = (page: number, pageSize: number) => (page - 1) * pageSize;

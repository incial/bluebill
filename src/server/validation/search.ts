import type { z } from 'zod';

export type RawSearchParams = Record<string, string | string[] | undefined>;

/**
 * Reads a page's query string through the same schema the API uses. An invalid value falls back to the defaults
 * instead of crashing the page (a bad bookmark should still open).
 */
export function parseSearchParams<T>(schema: z.ZodType<T>, raw: RawSearchParams): T {
  const flat = Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]));
  const parsed = schema.safeParse(flat);
  if (parsed.success) return parsed.data;
  return schema.parse({});
}

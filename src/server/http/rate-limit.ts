/**
 * Fixed-window limiter held in memory. It protects one server process; behind several instances use a shared
 * store (Redis) instead, or rely on the platform's edge rate limiting.
 */
export function createLimiter(opts: { windowMs: number; max: number }) {
  const hits = new Map<string, { count: number; reset: number }>();
  return function hit(key: string, now: number = Date.now()): { allowed: boolean; retryAfter: number } {
    let entry = hits.get(key);
    if (!entry || entry.reset <= now) {
      entry = { count: 0, reset: now + opts.windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    if (hits.size > 10_000) for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
    return { allowed: entry.count <= opts.max, retryAfter: Math.max(1, Math.ceil((entry.reset - now) / 1000)) };
  };
}

export type Limiter = ReturnType<typeof createLimiter>;

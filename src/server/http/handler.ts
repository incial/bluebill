import { ZodError, type z } from 'zod';
import { getDb } from '../db/client';
import type { Db } from '../db/types';
import { userForToken, readCookie } from '../auth/session';
import { getEnv } from '../env';
import { SESSION_COOKIE } from '@/lib/constants';
import type { SessionUser } from '@/types/domain';
import { AppError, badRequest, forbidden, translateDbError, unauthorized, tooManyRequests } from './errors';
import { createLimiter } from './rate-limit';

export type Access = 'public' | 'user' | 'admin';
type LimitName = 'auth' | 'public' | null;

const limiters = {
  auth: createLimiter({ windowMs: 15 * 60_000, max: 30 }),
  public: createLimiter({ windowMs: 60_000, max: 60 }),
  write: createLimiter({ windowMs: 60_000, max: 300 }),
};

export interface Ctx<P, Q, B, A extends Access> {
  req: Request;
  db: Db;
  params: P;
  query: Q;
  body: B;
  ip: string;
  token: string | null;
  user: A extends 'public' ? SessionUser | null : SessionUser;
}

interface RouteOptions<P, Q, B, A extends Access> {
  access?: A;
  params?: z.ZodType<P>;
  query?: z.ZodType<Q>;
  body?: z.ZodType<B>;
  limit?: LimitName;
}

export function clientIp(req: Request, trustProxy = getEnv().trustProxy): string {
  if (trustProxy) {
    const forwarded = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
    if (forwarded) return forwarded;
  }
  return req.headers.get('x-real-ip') ?? 'unknown';
}

/** Browsers send Origin on every cross-site write; refuse any that is not this site (CSRF defence in depth). */
function assertSameOrigin(req: Request): void {
  const origin = req.headers.get('origin');
  if (!origin) return;
  let host: string;
  try {
    host = new URL(origin).host;
  } catch {
    throw forbidden('Bad origin.');
  }
  const allowed = new Set<string>();
  const own = req.headers.get('host');
  if (own) allowed.add(own);
  const configured = getEnv().appOrigin;
  if (configured) allowed.add(new URL(configured).host);
  if (!allowed.has(host)) throw forbidden('Cross-origin request blocked.');
}

async function parseBody<B>(req: Request, schema: z.ZodType<B>): Promise<B> {
  if (!(req.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) {
    throw new AppError(415, 'unsupported', 'Content-Type must be application/json.');
  }
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw badRequest('Invalid JSON.');
  }
  return schema.parse(raw);
}

function errorResponse(error: unknown): Response {
  const translated = translateDbError(error);
  if (translated instanceof ZodError) {
    return Response.json(
      { error: { code: 'bad_request', message: 'Some fields are invalid.', details: translated.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) } },
      { status: 400 },
    );
  }
  if (translated instanceof AppError) {
    return Response.json(
      { error: { code: translated.code, message: translated.message, details: translated.details } },
      { status: translated.status, headers: translated.retryAfter ? { 'Retry-After': String(translated.retryAfter) } : undefined },
    );
  }
  console.error('Unhandled API error', error);
  return Response.json({ error: { code: 'internal', message: 'Something went wrong on our side. Please try again.' } }, { status: 500 });
}

/**
 * Wraps a route handler with everything every endpoint needs: authentication and role check, same-origin check on
 * writes, rate limiting, input validation, and uniform JSON errors. Handlers contain only business calls.
 */
export function route<P = undefined, Q = undefined, B = undefined, A extends Access = 'user'>(
  options: RouteOptions<P, Q, B, A>,
  handler: (ctx: Ctx<P, Q, B, A>) => Promise<unknown>,
) {
  const access = (options.access ?? 'user') as A;
  return async (req: Request, segment?: { params?: Promise<Record<string, string | string[]>> }): Promise<Response> => {
    try {
      const unsafe = req.method !== 'GET' && req.method !== 'HEAD';
      if (unsafe) assertSameOrigin(req);
      const ip = clientIp(req);
      if (options.limit) {
        const result = limiters[options.limit](ip);
        if (!result.allowed) throw tooManyRequests(result.retryAfter);
      }

      const db = await getDb();
      const token = readCookie(req.headers.get('cookie'), SESSION_COOKIE);
      const user = await userForToken(db, token);
      if (access !== 'public') {
        if (!user) throw unauthorized();
        if (access === 'admin' && user.role !== 'admin') throw forbidden('Admin access required.');
        if (unsafe) {
          const result = limiters.write(`u${user.id}`);
          if (!result.allowed) throw tooManyRequests(result.retryAfter);
        }
      }

      const params = options.params ? options.params.parse(segment?.params ? await segment.params : {}) : (undefined as P);
      const query = options.query ? options.query.parse(Object.fromEntries(new URL(req.url).searchParams)) : (undefined as Q);
      const body = options.body && unsafe ? await parseBody(req, options.body) : (undefined as B);

      const result = await handler({ req, db, params, query, body, ip, token, user: user as Ctx<P, Q, B, A>['user'] });
      return result instanceof Response ? result : Response.json(result ?? { ok: true });
    } catch (error) {
      return errorResponse(error);
    }
  };
}

export const created = (data: unknown) => Response.json(data, { status: 201 });

export function sessionCookie(token: string, maxAgeSeconds: number): string {
  const secure = getEnv().isProduction;
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure ? '; Secure' : ''}`;
}

export const clearedSessionCookie = () => sessionCookie('', 0);

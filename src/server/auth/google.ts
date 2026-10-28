import crypto from 'node:crypto';
import { AppError } from '../http/errors';

const CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);
const MAX_TOKEN_LENGTH = 4096;

export interface GoogleProfile {
  sub: string;
  email: string;
  name: string;
  picture: string;
}

export type GoogleVerifier = (idToken: string) => Promise<GoogleProfile>;

interface Jwk extends crypto.JsonWebKey {
  kid?: string;
}

const invalid = () => new AppError(401, 'unauthorized', 'Google sign-in could not be verified. Please try again.');

function decodePart(part: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>;
}

/**
 * Verifies a Google ID token: RS256 signature against Google's published keys, then issuer, audience (must be
 * OUR client id), expiry and a verified email. Nothing the browser claims is trusted until this passes.
 */
export function createGoogleVerifier(opts: { clientId: string; fetchImpl?: typeof fetch; now?: () => number }): GoogleVerifier {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const now = opts.now ?? Date.now;
  let cache: { keys: Jwk[]; expires: number } = { keys: [], expires: 0 };

  async function loadKeys(force: boolean): Promise<Jwk[]> {
    if (!force && cache.keys.length && cache.expires > now()) return cache.keys;
    const res = await fetchImpl(CERTS_URL, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new AppError(502, 'internal', 'Could not reach Google to verify your sign-in. Please try again.');
    const body = (await res.json()) as { keys?: Jwk[] };
    const maxAge = /max-age=(\d+)/.exec(res.headers.get('cache-control') ?? '');
    cache = { keys: Array.isArray(body.keys) ? body.keys : [], expires: now() + (maxAge?.[1] ? Number(maxAge[1]) * 1000 : 3_600_000) };
    return cache.keys;
  }

  return async function verify(idToken: string): Promise<GoogleProfile> {
    if (!opts.clientId) throw new AppError(503, 'internal', 'Google sign-in is not configured on this server.');
    if (typeof idToken !== 'string' || idToken.length > MAX_TOKEN_LENGTH) throw invalid();
    const parts = idToken.split('.');
    const [h, p, s] = parts;
    if (parts.length !== 3 || !h || !p || !s) throw invalid();

    let header: Record<string, unknown>;
    let claims: Record<string, unknown>;
    try {
      header = decodePart(h);
      claims = decodePart(p);
    } catch {
      throw invalid();
    }
    if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw invalid();

    let jwk = (await loadKeys(false)).find((k) => k.kid === header.kid);
    if (!jwk) jwk = (await loadKeys(true)).find((k) => k.kid === header.kid); // keys rotate; refetch once
    if (!jwk) throw invalid();

    let signatureOk = false;
    try {
      signatureOk = crypto.verify('RSA-SHA256', Buffer.from(`${h}.${p}`), crypto.createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(s, 'base64url'));
    } catch {
      signatureOk = false;
    }
    if (!signatureOk) throw invalid();

    const nowSeconds = Math.floor(now() / 1000);
    const { iss, aud, exp, iat, sub, email, email_verified: verified, name, picture } = claims;
    if (typeof iss !== 'string' || !ISSUERS.has(iss)) throw invalid();
    if (aud !== opts.clientId) throw invalid();
    if (typeof exp !== 'number' || exp <= nowSeconds) throw invalid();
    if (typeof iat === 'number' && iat > nowSeconds + 300) throw invalid();
    if (typeof sub !== 'string' || !sub || typeof email !== 'string' || !email) throw invalid();
    if (verified !== true && verified !== 'true') throw invalid();

    return {
      sub,
      email: email.toLowerCase(),
      name: typeof name === 'string' ? name.slice(0, 200) : '',
      picture: typeof picture === 'string' && picture.startsWith('https://') ? picture.slice(0, 500) : '',
    };
  };
}

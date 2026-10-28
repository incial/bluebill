import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createGoogleVerifier } from '@/server/auth/google';
import { AppError } from '@/server/http/errors';

const CLIENT = 'my-client-id.apps.googleusercontent.com';
const NOW = 1_800_000_000_000;

interface TestKey {
  kid: string;
  privateKey: crypto.KeyObject;
  jwk: crypto.JsonWebKey & { kid: string };
}

function keyPair(kid: string): TestKey {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  return { kid, privateKey, jwk: { ...publicKey.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig' } };
}

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

function sign(key: TestKey, claims: Record<string, unknown> = {}, header: Record<string, unknown> = {}): string {
  const h = b64({ alg: 'RS256', kid: key.kid, typ: 'JWT', ...header });
  const p = b64({
    iss: 'https://accounts.google.com', aud: CLIENT, sub: '1234', email: 'Jo@Example.com', email_verified: true, name: 'Jo',
    picture: 'https://lh3.googleusercontent.com/a/x', iat: NOW / 1000 - 10, exp: NOW / 1000 + 3000, ...claims,
  });
  const signature = crypto.sign('RSA-SHA256', Buffer.from(`${h}.${p}`), key.privateKey).toString('base64url');
  return `${h}.${p}.${signature}`;
}

function verifier(keys: TestKey[], calls?: { n: number }) {
  const fetchImpl = (async () => {
    if (calls) calls.n += 1;
    return { ok: true, headers: new Headers({ 'cache-control': 'public, max-age=3600' }), json: async () => ({ keys: keys.map((k) => k.jwk) }) };
  }) as unknown as typeof fetch;
  return createGoogleVerifier({ clientId: CLIENT, fetchImpl, now: () => NOW });
}

describe('Google ID token verification', () => {
  it('accepts a genuine token and normalises the profile', async () => {
    const k = keyPair('k1');
    expect(await verifier([k])(sign(k))).toEqual({ sub: '1234', email: 'jo@example.com', name: 'Jo', picture: 'https://lh3.googleusercontent.com/a/x' });
  });

  it('accepts email_verified as the string "true", as Google sometimes sends it', async () => {
    const k = keyPair('k1');
    expect((await verifier([k])(sign(k, { email_verified: 'true' }))).email).toBe('jo@example.com');
  });

  it('drops a non-https picture URL', async () => {
    const k = keyPair('k1');
    expect((await verifier([k])(sign(k, { picture: 'javascript:alert(1)' }))).picture).toBe('');
  });

  it('rejects everything that is not exactly right', async () => {
    const k = keyPair('k1');
    const stranger = keyPair('k1'); // same kid, different key
    const v = verifier([k]);
    const [h, p, s] = sign(k).split('.') as [string, string, string];
    const tampered = { ...(JSON.parse(Buffer.from(p, 'base64url').toString()) as object), email: 'admin@example.com' };
    const cases: Record<string, unknown> = {
      'wrong audience': sign(k, { aud: 'someone-elses-client' }),
      'wrong issuer': sign(k, { iss: 'https://evil.example' }),
      expired: sign(k, { exp: NOW / 1000 - 1 }),
      'exactly expired': sign(k, { exp: NOW / 1000 }),
      'issued in the future': sign(k, { iat: NOW / 1000 + 3600 }),
      'unverified email': sign(k, { email_verified: false }),
      'no email': sign(k, { email: undefined }),
      'no subject': sign(k, { sub: undefined }),
      'signed by a different key': sign(stranger),
      'tampered payload': `${h}.${b64(tampered)}.${s}`,
      'alg none': `${b64({ alg: 'none', kid: 'k1' })}.${p}.`,
      'HS256 downgrade': sign(k, {}, { alg: 'HS256' }),
      'unknown kid': sign(keyPair('zzz')),
      garbage: 'not-a-jwt',
      'two parts': `${h}.${p}`,
      empty: '',
      'not a string': 12345,
      oversized: 'a.'.repeat(5000),
    };
    for (const [name, token] of Object.entries(cases)) {
      await expect(v(token as string), name).rejects.toSatisfy((e: unknown) => e instanceof AppError && e.status === 401);
    }
  });

  it('refetches the key set once when Google rotates keys, and caches otherwise', async () => {
    const oldKey = keyPair('old');
    const newKey = keyPair('new');
    let published = [oldKey];
    const calls = { n: 0 };
    const fetchImpl = (async () => {
      calls.n += 1;
      return { ok: true, headers: new Headers(), json: async () => ({ keys: published.map((k) => k.jwk) }) };
    }) as unknown as typeof fetch;
    const verify = createGoogleVerifier({ clientId: CLIENT, fetchImpl, now: () => NOW });
    await verify(sign(oldKey));
    await verify(sign(oldKey));
    expect(calls.n).toBe(1);
    published = [newKey];
    await verify(sign(newKey));
    expect(calls.n).toBe(2);
  });

  it('refuses when the server has no client id configured', async () => {
    const k = keyPair('k1');
    const verify = createGoogleVerifier({ clientId: '', fetchImpl: (async () => { throw new Error('must not fetch'); }) as unknown as typeof fetch });
    await expect(verify(sign(k))).rejects.toMatchObject({ status: 503 });
  });

  it('treats a Google outage as an error, never as a pass', async () => {
    const k = keyPair('k1');
    const fetchImpl = (async () => ({ ok: false, headers: new Headers(), json: async () => ({}) })) as unknown as typeof fetch;
    const verify = createGoogleVerifier({ clientId: CLIENT, fetchImpl, now: () => NOW });
    await expect(verify(sign(k))).rejects.toMatchObject({ status: 502 });
  });
});

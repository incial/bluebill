import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '@/server/db/types';
import { endSession, hashToken, signInWithGoogle, startSession, userForToken } from '@/server/auth/session';
import { googleLogin } from '@/server/services/auth';
import { getActivity, getStats, getUserDetail, listUsers, updateUser } from '@/server/services/admin';
import { AppError } from '@/server/http/errors';
import { changeStatus } from '@/server/services/invoices';
import { create, makeUser, newDb, TODAY } from '../helpers';

let db: Db;
beforeAll(async () => { db = await newDb(); });
afterAll(() => db.close());

const failsWith = (p: Promise<unknown>, status: number) => expect(p).rejects.toSatisfy((e: unknown) => e instanceof AppError && e.status === status);
const profile = (n: string) => ({ sub: `g-${n}`, email: `${n}@example.com`, name: n, picture: '' });

describe('sign-in', () => {
  it('creates an account, an empty business profile and an audit entry on first sign-in only', async () => {
    const first = await signInWithGoogle(db, profile('newbie'), [], '1.1.1.1');
    const again = await signInWithGoogle(db, profile('newbie'), [], '1.1.1.1');
    expect(again.id).toBe(first.id);
    const [biz] = await db.query<{ email: string; next: number; prefix: string }>('SELECT email, next_invoice_number AS next, invoice_prefix AS prefix FROM businesses WHERE user_id = $1', [first.id]);
    expect(biz).toEqual({ email: 'newbie@example.com', next: 1, prefix: 'INV' });
    const [signups] = await db.query<{ n: number }>("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'user.signup' AND user_id = $1", [first.id]);
    expect(signups!.n).toBe(1);
  });

  it('promotes ADMIN_EMAILS accounts, including ones that already existed', async () => {
    const before = await signInWithGoogle(db, profile('boss'), [], 'ip');
    expect(before.role).toBe('user');
    const after = await signInWithGoogle(db, profile('boss'), ['boss@example.com'], 'ip');
    expect(after.role).toBe('admin');
  });

  it('refuses an email that belongs to a different Google account', async () => {
    await signInWithGoogle(db, profile('taken'), [], 'ip');
    await failsWith(signInWithGoogle(db, { ...profile('taken'), sub: 'someone-else' }, [], 'ip'), 409);
  });

  it('keeps the existing name when Google sends none', async () => {
    const u = await signInWithGoogle(db, { ...profile('named'), name: 'Real Name' }, [], 'ip');
    const again = await signInWithGoogle(db, { ...profile('named'), name: '' }, [], 'ip');
    expect(again.name).toBe(u.name);
  });
});

describe('sessions', () => {
  it('stores only a hash, resolves while valid, and dies on logout or expiry', async () => {
    const user = await makeUser(db, 'sess');
    const { token } = await startSession(db, user, 'jest', 30, 'ip');
    const stored = await db.query<{ token_hash: string }>('SELECT token_hash FROM sessions WHERE user_id = $1', [user.id]);
    expect(stored.every((r) => r.token_hash !== token && r.token_hash === hashToken(token))).toBe(true);
    expect((await userForToken(db, token))?.id).toBe(user.id);
    await endSession(db, token);
    expect(await userForToken(db, token)).toBeNull();

    const second = await startSession(db, user, 'jest', 30, 'ip');
    await db.query("UPDATE sessions SET expires_at = now() - interval '1 second' WHERE user_id = $1", [user.id]);
    expect(await userForToken(db, second.token)).toBeNull();
  });

  it('rejects empty, oversized and unknown tokens', async () => {
    expect(await userForToken(db, null)).toBeNull();
    expect(await userForToken(db, '')).toBeNull();
    expect(await userForToken(db, 'x'.repeat(500))).toBeNull();
    expect(await userForToken(db, 'nope')).toBeNull();
  });

  it('purges expired sessions when a new one starts', async () => {
    const user = await makeUser(db, 'purge');
    await startSession(db, user, 'a', 30, 'ip');
    await db.query("UPDATE sessions SET expires_at = now() - interval '1 day' WHERE user_id = $1", [user.id]);
    await startSession(db, user, 'b', 30, 'ip');
    const [r] = await db.query<{ n: number }>('SELECT COUNT(*) AS n FROM sessions WHERE user_id = $1', [user.id]);
    expect(r!.n).toBe(1);
  });
});

describe('google login service', () => {
  const verifierFor = (p: ReturnType<typeof profile>) => async () => p;
  const input = { credential: 'x', adminEmails: [] as string[], userAgent: 'ua', ip: 'ip', sessionDays: 30 };

  it('signs in with a valid credential', async () => {
    const r = await googleLogin(db, verifierFor(profile('goodlogin')), input);
    expect(r.user.email).toBe('goodlogin@example.com');
    expect((await userForToken(db, r.token))?.id).toBe(r.user.id);
    expect(r.maxAgeSeconds).toBe(30 * 86400);
  });

  it('a verifier failure creates nothing', async () => {
    const bad = async () => { throw new AppError(401, 'unauthorized', 'nope'); };
    await failsWith(googleLogin(db, bad, input), 401);
    const rows = await db.query("SELECT 1 FROM users WHERE email = 'nobody@example.com'");
    expect(rows).toHaveLength(0);
  });

  it('a suspended account is refused, logged, and gets no session', async () => {
    const r = await googleLogin(db, verifierFor(profile('banned')), input);
    await db.query("UPDATE users SET status = 'suspended' WHERE id = $1", [r.user.id]);
    await failsWith(googleLogin(db, verifierFor(profile('banned')), input), 403);
    expect(await userForToken(db, r.token)).toBeNull(); // even the old session stops working
    const [blocked] = await db.query<{ n: number }>("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'login.blocked' AND user_id = $1", [r.user.id]);
    expect(blocked!.n).toBe(1);
  });
});

describe('admin', () => {
  it('lists accounts with their invoice totals in one page, sorted and searchable', async () => {
    const adb = await newDb();
    const a = await makeUser(adb, 'zoe');
    const b = await makeUser(adb, 'adam');
    await makeUser(adb, 'mike');
    const i1 = await create(adb, a.id); // 5,900.00 incl. GST on 2 x 5,000 at 18%
    await changeStatus(adb, a.id, i1.id, 'paid', '2026-10-05', TODAY);
    await create(adb, a.id);
    await create(adb, b.id, { status: 'draft' });
    await adb.query("UPDATE businesses SET name = 'Zoe Studio' WHERE user_id = $1", [a.id]);

    const byName = await listUsers(adb, { sort: 'name', page: 1, pageSize: 10 });
    expect(byName.items.map((u) => u.name)).toEqual(['adam', 'mike', 'zoe']);
    const zoe = byName.items.find((u) => u.name === 'zoe')!;
    expect(zoe).toMatchObject({ invoiceCount: 2, collected: i1.total, outstanding: i1.total, business: 'Zoe Studio' });
    expect(byName.items.find((u) => u.name === 'adam')).toMatchObject({ invoiceCount: 0, collected: 0, outstanding: 0 }); // drafts are not counted
    expect((await listUsers(adb, { q: 'studio', sort: 'joined', page: 1, pageSize: 10 })).items.map((u) => u.name)).toEqual(['zoe']);
    const paged = await listUsers(adb, { sort: 'name', page: 2, pageSize: 2 });
    expect(paged.items.map((u) => u.name)).toEqual(['zoe']);
    expect(paged.total).toBe(3);
    await adb.close();
  });

  it('stats count the whole product', async () => {
    const adb = await newDb();
    const a = await makeUser(adb, 'one');
    await makeUser(adb, 'two');
    const inv = await create(adb, a.id);
    await create(adb, a.id, { status: 'draft' });
    await changeStatus(adb, a.id, inv.id, 'paid', '2026-10-05', TODAY);
    await create(adb, a.id);
    const s = await getStats(adb);
    expect(s).toMatchObject({ totalUsers: 2, active30d: 2, new7d: 2, suspended: 0, totalInvoices: 2, totalCollected: inv.total, totalOutstanding: inv.total });
    await adb.close();
  });

  it('role and status changes have guardrails and leave an audit trail', async () => {
    const adb = await newDb();
    const root = await signInWithGoogle(adb, profile('root'), ['root@example.com'], 'ip');
    const mod = await signInWithGoogle(adb, profile('mod'), [], 'ip');
    const user = await signInWithGoogle(adb, profile('victim'), [], 'ip');
    const roots = ['root@example.com'];

    await failsWith(updateUser(adb, root, root.id, { role: 'user' }, roots, 'ip'), 400); // not yourself
    await updateUser(adb, root, mod.id, { role: 'admin' }, roots, 'ip');
    const promoted = { ...mod, role: 'admin' as const };
    await failsWith(updateUser(adb, promoted, root.id, { role: 'user' }, roots, 'ip'), 400); // ADMIN_EMAILS accounts are permanent
    await failsWith(updateUser(adb, promoted, root.id, { status: 'suspended' }, roots, 'ip'), 400);
    await failsWith(updateUser(adb, root, 999_999, { role: 'admin' }, roots, 'ip'), 404);

    const { token } = await startSession(adb, user, 'ua', 30, 'ip');
    await updateUser(adb, root, user.id, { status: 'suspended' }, roots, 'ip');
    expect(await userForToken(adb, token)).toBeNull();
    const log = await getActivity(adb, 50);
    expect(log.map((e) => e.action)).toEqual(expect.arrayContaining(['admin.role', 'admin.status', 'user.signup', 'login']));
    expect(log.find((e) => e.action === 'admin.status')?.detail).toBe('victim@example.com: active -> suspended');
    await adb.close();
  });

  it("user detail shows an account's invoices", async () => {
    const adb = await newDb();
    const u = await makeUser(adb, 'detail');
    await create(adb, u.id);
    const d = await getUserDetail(adb, u.id, TODAY);
    expect(d.user.email).toBe('detail@example.com');
    expect(d.invoices).toHaveLength(1);
    expect(d.invoiceTotal).toBe(1);
    await failsWith(getUserDetail(adb, 424_242, TODAY), 404);
    await adb.close();
  });
});

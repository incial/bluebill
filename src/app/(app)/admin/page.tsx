import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { requireAdmin } from '@/server/auth/current-user';
import { getDb } from '@/server/db/client';
import { accountLeaderboard } from '@/server/services/leaderboards';
import { getActivity, getStats, listUsers } from '@/server/services/admin';
import { adminUserListQuery } from '@/server/validation/schemas';
import { parseSearchParams, type RawSearchParams } from '@/server/validation/search';
import { UserActions } from '@/components/admin/UserActions';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { StatCard } from '@/components/ui/StatCard';
import { Tabs } from '@/components/ui/Tabs';
import { prettyDate } from '@/lib/dates';
import { formatINR } from '@/lib/money';

export const metadata: Metadata = { title: 'Admin' };

const ACTION_LABELS: Record<string, string> = {
  login: 'Signed in', 'user.signup': 'New account', 'login.blocked': 'Blocked sign-in', 'admin.role': 'Role changed',
  'admin.status': 'Account status changed', 'invoice.reported_paid': 'Customer said they paid',
};

async function AccountLeaderboard({ metric }: { metric: 'collected' | 'billed' }) {
  const leaders = await accountLeaderboard(await getDb(), { metric, limit: 10 });
  return (
    <Card title={`Top accounts this month, by ${metric === 'collected' ? 'money collected' : 'amount billed'}`} actions={
      <Tabs items={[{ label: 'Collected', href: '/admin?board=collected', active: metric === 'collected' }, { label: 'Billed', href: '/admin?board=billed', active: metric === 'billed' }]} />
    }>
      {leaders.length === 0 ? <EmptyState title="Nothing this month yet." /> : (
        <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 }}>
          {leaders.map((l) => (
            <li key={l.userId} className="row-between">
              <span className="row" style={{ gap: 10 }}>
                <span className="num faint" style={{ width: 22 }}>{l.rank}</span>
                <Link href={`/admin/users/${l.userId}`} style={{ color: 'var(--text)', fontWeight: 600 }}>{l.business || l.name || l.email}</Link>
                <span className="faint" style={{ fontSize: 12 }}>{l.invoiceCount} invoice{l.invoiceCount === 1 ? '' : 's'}</span>
              </span>
              <span className="num">{formatINR(metric === 'collected' ? l.collected : l.billed)}</span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

async function RecentActivity() {
  const events = await getActivity(await getDb(), 15);
  return (
    <Card title="Recent activity">
      {events.length === 0 ? <EmptyState title="Nothing yet." /> : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {events.map((e) => (
            <li key={e.id} className="row-between" style={{ padding: '10px 0', borderTop: '1px solid var(--border)', alignItems: 'flex-start' }}>
              <div>
                <strong>{ACTION_LABELS[e.action] ?? e.action}</strong> <span className="muted">{e.actor}</span>
                {e.detail ? <div className="faint" style={{ fontSize: 12 }}>{e.detail}</div> : null}
              </div>
              <time className="faint" style={{ fontSize: 12, whiteSpace: 'nowrap' }} dateTime={e.createdAt}>{new Date(e.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })}</time>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export default async function AdminPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const admin = await requireAdmin();
  const raw = await searchParams;
  const query = parseSearchParams(adminUserListQuery, raw);
  const board = raw.board === 'billed' ? 'billed' : 'collected';
  const db = await getDb();
  const [stats, users] = await Promise.all([getStats(db), listUsers(db, query)]);

  return (
    <>
      <PageHeader title="Admin" subtitle="Everyone using Bluebill, and how it is going." />
      <div className="stack">
        <div className="grid-auto">
          <StatCard label="Total users" value={String(stats.totalUsers)} note={`${stats.active30d} active in 30 days · ${stats.new7d} new this week · ${stats.suspended} suspended`} />
          <StatCard label="Invoices issued" value={String(stats.totalInvoices)} />
          <StatCard label="Collected, all users" value={formatINR(stats.totalCollected)} />
          <StatCard label="Outstanding, all users" value={formatINR(stats.totalOutstanding)} accent />
        </div>

        <div className="grid-2">
          <Suspense fallback={<Card title="Top accounts"><p className="muted">Loading…</p></Card>}><AccountLeaderboard metric={board} /></Suspense>
          <Suspense fallback={<Card title="Recent activity"><p className="muted">Loading…</p></Card>}><RecentActivity /></Suspense>
        </div>

        <Card title="Accounts" flush actions={
          <form className="row" method="get" action="/admin" role="search" style={{ padding: 0 }}>
            <input className="input" name="q" defaultValue={query.q ?? ''} placeholder="Search name, email, business" aria-label="Search accounts" style={{ width: 240 }} />
            <select className="select" name="sort" defaultValue={query.sort} aria-label="Sort accounts" style={{ width: 150 }}>
              <option value="joined">Newest</option><option value="lastLogin">Last seen</option><option value="name">Name</option>
            </select>
            <button className="btn btn-sm" type="submit">Apply</button>
          </form>
        }>
          {users.items.length === 0 ? <EmptyState title="No accounts match." /> : (
            <div className="table-scroll">
              <table className="table">
                <thead><tr><th>Account</th><th className="hide-mobile">Joined</th><th className="hide-mobile">Last seen</th><th className="right">Invoices</th><th className="right">Collected</th><th className="right">Outstanding</th><th /></tr></thead>
                <tbody>
                  {users.items.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <Link href={`/admin/users/${u.id}`} style={{ fontWeight: 700 }}>{u.name || u.email.split('@')[0]}</Link>
                        {u.role === 'admin' ? <span className="badge badge-pending" style={{ marginLeft: 8 }}>Admin</span> : null}
                        {u.status === 'suspended' ? <span className="badge badge-overdue" style={{ marginLeft: 8 }}>Suspended</span> : null}
                        <div className="muted" style={{ fontSize: 12 }}>{u.email}{u.business ? ` · ${u.business}` : ''}</div>
                      </td>
                      <td className="hide-mobile muted">{prettyDate(u.createdAt.slice(0, 10))}</td>
                      <td className="hide-mobile muted">{u.lastLoginAt ? prettyDate(u.lastLoginAt.slice(0, 10)) : '—'}</td>
                      <td className="right num">{u.invoiceCount}</td>
                      <td className="right num">{formatINR(u.collected)}</td>
                      <td className="right num">{formatINR(u.outstanding)}</td>
                      <td className="right"><UserActions id={u.id} email={u.email} role={u.role} status={u.status} isSelf={u.id === admin.id} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pagination basePath="/admin" params={{ q: query.q, sort: query.sort === 'joined' ? undefined : query.sort }} page={query.page} pageSize={query.pageSize} total={users.total} />
        </Card>
      </div>
    </>
  );
}

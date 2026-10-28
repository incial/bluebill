import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { requireUser } from '@/server/auth/current-user';
import { getDb } from '@/server/db/client';
import { getDashboard } from '@/server/services/analytics';
import { customerLeaderboard } from '@/server/services/leaderboards';
import { MonthlyBars } from '@/components/charts/MonthlyBars';
import { InvoiceTable } from '@/components/invoices/InvoiceTable';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { LinkButton } from '@/components/ui/Button';
import { PageHeader } from '@/components/ui/PageHeader';
import { StatCard } from '@/components/ui/StatCard';
import { formatINR } from '@/lib/money';
import { prettyDate } from '@/lib/dates';

export const metadata: Metadata = { title: 'Dashboard' };

/** Streams in separately so the headline numbers are not held up by the leaderboard query. */
async function TopCustomers({ userId }: { userId: number }) {
  const leaders = await customerLeaderboard(await getDb(), userId, { metric: 'collected', limit: 5 });
  return (
    <Card title="Top customers this year" actions={<Link href="/customers" style={{ fontSize: 13 }}>All customers</Link>}>
      {leaders.length === 0 ? (
        <EmptyState title="No payments yet">Customers who have paid you appear here.</EmptyState>
      ) : (
        <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 }}>
          {leaders.map((l) => (
            <li key={l.customerId} className="row-between">
              <span className="row" style={{ gap: 10 }}>
                <span className="num faint" style={{ width: 20 }}>{l.rank}</span>
                <Link href={`/customers/${l.customerId}`} style={{ color: 'var(--text)', fontWeight: 600 }}>{l.name}</Link>
              </span>
              <span className="num">{formatINR(l.collected)}</span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

export default async function DashboardPage() {
  const user = await requireUser();
  const data = await getDashboard(await getDb(), user.id);
  const isNew = data.recent.length === 0;

  return (
    <>
      <PageHeader title="Dashboard" subtitle={prettyDate(data.today)} actions={<LinkButton variant="primary" href="/invoices/new">＋ New invoice</LinkButton>} />

      {isNew ? (
        <Card>
          <EmptyState title="Welcome to Bluebill">
            <p style={{ margin: '0 0 14px' }}>Add your business details once, then create your first invoice.</p>
            <div className="row" style={{ justifyContent: 'center' }}>
              <LinkButton href="/settings">Business settings</LinkButton>
              <LinkButton variant="primary" href="/invoices/new">Create an invoice</LinkButton>
            </div>
          </EmptyState>
        </Card>
      ) : (
        <div className="stack">
          <div className="grid-auto">
            <StatCard label="Overdue" value={formatINR(data.overdueAmount)} note={`${data.overdueCount} invoice${data.overdueCount === 1 ? '' : 's'}`} />
            <StatCard label="Outstanding" value={formatINR(data.outstandingAmount)} note={`${data.pendingCount} pending, ${data.overdueCount} overdue`} />
            <StatCard label="Collected this month" value={formatINR(data.collectedThisMonth)} accent />
            <StatCard label="Average time to get paid" value={data.avgDaysToPay === null ? '—' : `${data.avgDaysToPay} days`} note={`${data.paidCount} paid invoices`} />
          </div>

          <div className="grid-2">
            <Card title="Monthly income" actions={<span className="muted num" style={{ fontSize: 13 }}>{formatINR(data.sixMonthIncome)} in 6 months</span>}>
              <MonthlyBars months={data.months} />
            </Card>
            <Suspense fallback={<Card title="Top customers this year"><p className="muted">Loading…</p></Card>}>
              <TopCustomers userId={user.id} />
            </Suspense>
          </div>

          {data.upcomingRecurring.length ? (
            <Card title="Recurring invoices">
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 }}>
                {data.upcomingRecurring.map((r) => (
                  <li key={r.id} className="row-between">
                    <Link href={`/invoices/${r.id}`} style={{ color: 'var(--text)', fontWeight: 600 }}>{r.customerName} · {r.number}</Link>
                    <span className="muted">
                      {r.nextDate <= data.today ? <span className="badge badge-overdue" style={{ marginRight: 8 }}>Due to issue</span> : null}
                      {prettyDate(r.nextDate)} · <span className="num">{formatINR(r.total)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          <Card title="Recent invoices" flush actions={<Link href="/invoices" style={{ fontSize: 13 }}>View all</Link>}>
            <InvoiceTable rows={data.recent} />
          </Card>
        </div>
      )}
    </>
  );
}

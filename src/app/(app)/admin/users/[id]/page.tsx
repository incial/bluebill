import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAdmin } from '@/server/auth/current-user';
import { getDb } from '@/server/db/client';
import { orNotFound } from '@/server/http/page-helpers';
import { getUserDetail } from '@/server/services/admin';
import { idParam } from '@/server/validation/schemas';
import { UserActions } from '@/components/admin/UserActions';
import { InvoiceTable } from '@/components/invoices/InvoiceTable';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';

export const metadata: Metadata = { title: 'Account' };

export default async function AdminUserPage({ params }: { params: Promise<{ id: string }> }) {
  const parsed = idParam.safeParse((await params).id);
  if (!parsed.success) notFound();
  const admin = await requireAdmin();
  const d = await orNotFound(getUserDetail(await getDb(), parsed.data));
  return (
    <>
      <div className="muted" style={{ fontSize: 13 }}><Link href="/admin">← Admin</Link></div>
      <PageHeader title={d.user.name || d.user.email} subtitle={`${d.user.email}${d.businessName ? ` · ${d.businessName}` : ''}`} actions={<UserActions id={d.user.id} email={d.user.email} role={d.user.role} status={d.user.status} isSelf={d.user.id === admin.id} />} />
      <div className="stack">
        <Card>
          <div className="grid-auto" style={{ gap: 20 }}>
            <div><div className="muted" style={{ fontSize: 12 }}>Role</div><strong>{d.user.role}</strong></div>
            <div><div className="muted" style={{ fontSize: 12 }}>Status</div><strong>{d.user.status}</strong></div>
            <div><div className="muted" style={{ fontSize: 12 }}>Active sessions</div><strong>{d.activeSessions}</strong></div>
            <div><div className="muted" style={{ fontSize: 12 }}>Invoices (all)</div><strong>{d.invoiceTotal}</strong></div>
          </div>
        </Card>
        <Card title={`Invoices (latest ${d.invoices.length})`} flush>
          <InvoiceTable rows={d.invoices} emptyText="This account has no invoices yet." />
        </Card>
        <p className="faint" style={{ fontSize: 12 }}>Administrators can see every account&apos;s invoices. Mention this in your privacy policy.</p>
      </div>
    </>
  );
}

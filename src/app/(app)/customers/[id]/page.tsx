import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/server/auth/current-user';
import { getDb } from '@/server/db/client';
import { orNotFound } from '@/server/http/page-helpers';
import { getCustomer } from '@/server/services/customers';
import { listInvoices } from '@/server/services/invoices';
import { idParam, pageQuery } from '@/server/validation/schemas';
import { parseSearchParams, type RawSearchParams } from '@/server/validation/search';
import { CustomerForm } from '@/components/customers/CustomerForm';
import { DeleteButton } from '@/components/customers/DeleteButton';
import { InvoiceTable } from '@/components/invoices/InvoiceTable';
import { Card } from '@/components/ui/Card';
import { LinkButton } from '@/components/ui/Button';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';

export const metadata: Metadata = { title: 'Customer' };

export default async function CustomerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<RawSearchParams> }) {
  const parsed = idParam.safeParse((await params).id);
  if (!parsed.success) notFound();
  const user = await requireUser();
  const db = await getDb();
  const paging = parseSearchParams(pageQuery, await searchParams);
  const [customer, invoices] = await Promise.all([
    orNotFound(getCustomer(db, user.id, parsed.data)),
    listInvoices(db, user.id, { ...paging, customerId: parsed.data }),
  ]);
  return (
    <>
      <div className="muted" style={{ fontSize: 13 }}><Link href="/customers">← Customers</Link></div>
      <PageHeader title={customer.name} actions={<><LinkButton variant="primary" href={`/invoices/new?customer=${customer.id}`}>＋ Invoice</LinkButton>{invoices.total === 0 ? <DeleteButton small={false} endpoint={`/api/customers/${customer.id}`} what={`customer ${customer.name}`} redirectTo="/customers" /> : null}</>} />
      <div className="stack">
        <Card title="Invoices" flush>
          <InvoiceTable rows={invoices.items} emptyText="No invoices for this customer yet." />
          <Pagination basePath={`/customers/${customer.id}`} params={{}} page={paging.page} pageSize={paging.pageSize} total={invoices.total} />
        </Card>
        <Card title="Details"><CustomerForm customer={customer} /></Card>
      </div>
    </>
  );
}

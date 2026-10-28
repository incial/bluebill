import type { Metadata } from 'next';
import { requireUser } from '@/server/auth/current-user';
import { getDb } from '@/server/db/client';
import { listInvoices } from '@/server/services/invoices';
import { invoiceListQuery } from '@/server/validation/schemas';
import { parseSearchParams, type RawSearchParams } from '@/server/validation/search';
import { InvoiceTable } from '@/components/invoices/InvoiceTable';
import { Card } from '@/components/ui/Card';
import { LinkButton } from '@/components/ui/Button';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { Tabs } from '@/components/ui/Tabs';

export const metadata: Metadata = { title: 'Invoices' };

const STATUS_TABS = [['', 'All'], ['draft', 'Draft'], ['pending', 'Pending'], ['paid', 'Paid'], ['overdue', 'Overdue']] as const;

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const user = await requireUser();
  const query = parseSearchParams(invoiceListQuery, await searchParams);
  const { items, total } = await listInvoices(await getDb(), user.id, query);

  const keep = { q: query.q, from: query.from, to: query.to };
  const tabHref = (status: string) => {
    const p = new URLSearchParams();
    if (status) p.set('status', status);
    for (const [k, v] of Object.entries(keep)) if (v) p.set(k, v);
    const qs = p.toString();
    return qs ? `/invoices?${qs}` : '/invoices';
  };

  return (
    <>
      <PageHeader title="Invoices" actions={<LinkButton variant="primary" href="/invoices/new">＋ New invoice</LinkButton>} />
      <div className="stack">
        <div className="row-between">
          <Tabs items={STATUS_TABS.map(([value, label]) => ({ label, href: tabHref(value), active: (query.status ?? '') === value }))} />
          <form className="row" method="get" action="/invoices" role="search">
            {query.status ? <input type="hidden" name="status" value={query.status} /> : null}
            <input className="input" name="q" defaultValue={query.q ?? ''} placeholder="Search invoice or customer" aria-label="Search invoices" style={{ width: 240 }} />
            <input className="input" type="date" name="from" defaultValue={query.from ?? ''} aria-label="Issued from" style={{ width: 150 }} />
            <input className="input" type="date" name="to" defaultValue={query.to ?? ''} aria-label="Issued to" style={{ width: 150 }} />
            <button className="btn btn-sm" type="submit">Filter</button>
          </form>
        </div>
        <Card flush>
          <InvoiceTable rows={items} emptyText={query.q || query.status || query.from || query.to ? 'No invoices match these filters.' : 'No invoices yet.'} />
          <Pagination basePath="/invoices" params={{ status: query.status, ...keep }} page={query.page} pageSize={query.pageSize} total={total} />
        </Card>
      </div>
    </>
  );
}

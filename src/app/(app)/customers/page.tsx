import type { Metadata } from 'next';
import Link from 'next/link';
import { requireUser } from '@/server/auth/current-user';
import { getDb } from '@/server/db/client';
import { listCustomers } from '@/server/services/customers';
import { customerListQuery } from '@/server/validation/schemas';
import { parseSearchParams, type RawSearchParams } from '@/server/validation/search';
import { CustomerForm } from '@/components/customers/CustomerForm';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { formatINR } from '@/lib/money';

export const metadata: Metadata = { title: 'Customers' };

export default async function CustomersPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const user = await requireUser();
  const query = parseSearchParams(customerListQuery, await searchParams);
  const { items, total } = await listCustomers(await getDb(), user.id, query);

  return (
    <>
      <PageHeader title="Customers" subtitle="Everyone you bill, and what they owe." />
      <div className="stack">
        <form className="row" method="get" action="/customers" role="search">
          <input className="input" name="q" defaultValue={query.q ?? ''} placeholder="Search customers" aria-label="Search customers" style={{ maxWidth: 320 }} />
          <button className="btn btn-sm" type="submit">Search</button>
        </form>
        <Card flush>
          {items.length === 0 ? (
            <EmptyState title={query.q ? 'No customers match that search.' : 'No customers yet.'}>Add one below, or save a customer while creating an invoice.</EmptyState>
          ) : (
            <div className="table-scroll">
              <table className="table">
                <thead><tr><th>Customer</th><th className="hide-mobile">Contact</th><th className="right">Invoices</th><th className="right">Billed</th><th className="right">Outstanding</th></tr></thead>
                <tbody>
                  {items.map((c) => (
                    <tr key={c.id}>
                      <td><Link href={`/customers/${c.id}`} style={{ fontWeight: 700 }}>{c.name}</Link></td>
                      <td className="hide-mobile muted">{[c.contact, c.email].filter(Boolean).join(' · ') || '—'}</td>
                      <td className="right num">{c.invoiceCount}</td>
                      <td className="right num">{formatINR(c.billed)}</td>
                      <td className="right num">{formatINR(c.outstanding)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pagination basePath="/customers" params={{ q: query.q }} page={query.page} pageSize={query.pageSize} total={total} />
        </Card>
        <Card title="Add a customer"><CustomerForm /></Card>
      </div>
    </>
  );
}

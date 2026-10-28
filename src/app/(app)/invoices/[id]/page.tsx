import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/server/auth/current-user';
import { getDb } from '@/server/db/client';
import { orNotFound } from '@/server/http/page-helpers';
import { getBusiness } from '@/server/services/business';
import { getInvoice } from '@/server/services/invoices';
import { idParam } from '@/server/validation/schemas';
import { InvoiceActions } from '@/components/invoices/InvoiceActions';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { formatINRFixed, basisPointsToPercent } from '@/lib/money';
import { prettyDate } from '@/lib/dates';

export const metadata: Metadata = { title: 'Invoice' };

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const parsed = idParam.safeParse((await params).id);
  if (!parsed.success) notFound();
  const user = await requireUser();
  const db = await getDb();
  const invoice = await orNotFound(getInvoice(db, user.id, parsed.data));
  const business = await getBusiness(db, user.id);

  return (
    <div className="stack">
      <header className="row-between">
        <div>
          <div className="muted" style={{ fontSize: 13 }}><Link href="/invoices">← Invoices</Link></div>
          <div className="row" style={{ marginTop: 6, gap: 14 }}>
            <h1 style={{ fontSize: 34 }}>{invoice.number}</h1>
            <StatusBadge status={invoice.displayStatus} />
            {invoice.payReported && invoice.status === 'sent' ? <span className="badge badge-pending">Customer says they paid</span> : null}
          </div>
          <p className="muted" style={{ margin: '6px 0 0', fontSize: 13.5 }}>
            Issued {prettyDate(invoice.issueDate)} · Due {prettyDate(invoice.dueDate)}{invoice.paidOn ? ` · Paid ${prettyDate(invoice.paidOn)}` : ''}
            {invoice.recurEvery ? ` · Repeats ${invoice.recurEvery.toLowerCase()}, next ${prettyDate(invoice.recurNext)}` : ''}
          </p>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div className="muted" style={{ fontSize: 12.5 }}>Customer</div>
          <div style={{ fontWeight: 700, fontSize: 16 }}>{invoice.customerId ? <Link href={`/customers/${invoice.customerId}`} style={{ color: 'var(--text)' }}>{invoice.customer.name}</Link> : invoice.customer.name}</div>
          <div className="muted" style={{ fontSize: 13 }}>{[invoice.customer.contact, invoice.customer.email].filter(Boolean).join(' · ')}</div>
        </div>
      </header>

      <Card><InvoiceActions invoice={invoice} businessName={business.name} /></Card>

      <Card title="Items" flush>
        <div className="table-scroll">
          <table className="table">
            <thead><tr><th>Item</th><th className="right">Qty</th><th className="right">Rate</th><th className="right">Amount</th></tr></thead>
            <tbody>
              {invoice.items.map((i) => (
                <tr key={i.position}>
                  <td><div style={{ fontWeight: 600 }}>{i.name}</div>{i.description ? <div className="muted" style={{ fontSize: 12.5 }}>{i.description}</div> : null}</td>
                  <td className="right num">{i.qty}</td>
                  <td className="right num">{formatINRFixed(i.rate)}</td>
                  <td className="right num">{formatINRFixed(i.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <dl style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '8px 28px', margin: 0, padding: '16px 24px 22px', maxWidth: 440, marginLeft: 'auto' }}>
          <dt className="muted">Subtotal</dt><dd className="num" style={{ margin: 0, textAlign: 'right' }}>{formatINRFixed(invoice.subtotal)}</dd>
          <dt className="muted">CGST {basisPointsToPercent(invoice.taxBp / 2)}%</dt><dd className="num" style={{ margin: 0, textAlign: 'right' }}>{formatINRFixed(invoice.cgst)}</dd>
          <dt className="muted">SGST {basisPointsToPercent(invoice.taxBp / 2)}%</dt><dd className="num" style={{ margin: 0, textAlign: 'right' }}>{formatINRFixed(invoice.sgst)}</dd>
          <dt style={{ fontWeight: 700 }}>Total</dt><dd className="num" style={{ margin: 0, textAlign: 'right', fontWeight: 700, fontSize: 20 }}>{formatINRFixed(invoice.total)}</dd>
        </dl>
      </Card>
    </div>
  );
}

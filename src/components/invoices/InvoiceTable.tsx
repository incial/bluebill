import Link from 'next/link';
import type { InvoiceListRow } from '@/types/domain';
import { formatINRFixed } from '@/lib/money';
import { prettyDate } from '@/lib/dates';
import { EmptyState } from '../ui/EmptyState';
import { StatusBadge } from '../ui/StatusBadge';

export function InvoiceTable({ rows, emptyText = 'No invoices yet.' }: { rows: InvoiceListRow[]; emptyText?: string }) {
  if (rows.length === 0) return <EmptyState title={emptyText} />;
  return (
    <div className="table-scroll">
      <table className="table">
        <thead>
          <tr>
            <th>Invoice</th>
            <th>Customer</th>
            <th className="hide-mobile">Issued</th>
            <th className="hide-mobile">Due</th>
            <th>Status</th>
            <th className="right">Total</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td><Link href={`/invoices/${r.id}`} style={{ fontWeight: 700 }}>{r.number}</Link>{r.recurEvery ? <span className="faint" title={`Repeats ${r.recurEvery.toLowerCase()}`}> ↻</span> : null}</td>
              <td>{r.customerName}</td>
              <td className="hide-mobile muted">{prettyDate(r.issueDate)}</td>
              <td className="hide-mobile muted">{prettyDate(r.dueDate)}</td>
              <td><StatusBadge status={r.displayStatus} />{r.payReported && r.status === 'sent' ? <span className="faint" title="The customer says they have paid"> ●</span> : null}</td>
              <td className="right num">{formatINRFixed(r.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

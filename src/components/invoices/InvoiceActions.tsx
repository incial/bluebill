'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { apiRequest } from '@/lib/api-client';
import { useAction } from '@/lib/hooks/use-action';
import { formatINR } from '@/lib/money';
import { prettyDate } from '@/lib/dates';
import type { InvoiceDetail } from '@/types/domain';
import { Alert } from '../ui/Alert';
import { Button, LinkButton } from '../ui/Button';

export function InvoiceActions({ invoice, businessName }: { invoice: InvoiceDetail; businessName: string }) {
  const router = useRouter();
  const { run, pending, error } = useAction();
  const [copied, setCopied] = useState(false);
  const id = invoice.id;

  const link = () => `${window.location.origin}/pay/${invoice.publicToken}`;
  const message = () =>
    `Hi ${invoice.customer.contact || invoice.customer.name}, here is invoice ${invoice.number} from ${businessName || 'us'} for ${formatINR(invoice.total)}, due ${prettyDate(invoice.dueDate)}. You can view and pay it here: ${link()}`;

  const setStatus = (status: 'sent' | 'paid') => run(() => apiRequest('POST', `/api/invoices/${id}/status`, { status }));

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link());
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt('Copy this payment link:', link());
    }
  }

  const canShare = invoice.status !== 'draft';
  return (
    <div className="stack-sm">
      {error ? <Alert>{error}</Alert> : null}
      <div className="row">
        {invoice.status === 'draft' ? <Button variant="primary" disabled={pending} onClick={() => setStatus('sent')}>Mark as sent</Button> : null}
        {invoice.status === 'sent' ? <Button variant="primary" disabled={pending} onClick={() => setStatus('paid')}>Mark as paid</Button> : null}
        {invoice.status === 'paid' ? <Button disabled={pending} onClick={() => setStatus('sent')}>Mark as unpaid</Button> : null}
        <LinkButton href={`/invoices/${id}/edit`}>Edit</LinkButton>
        <LinkButton href={`/invoices/${id}/print`}>Preview &amp; print</LinkButton>
        <Button disabled={pending} onClick={() => run(() => apiRequest<InvoiceDetail>('POST', `/api/invoices/${id}/duplicate`, {}), { refresh: false, onDone: (copy) => router.push(`/invoices/${copy.id}`) })}>Duplicate</Button>
        {invoice.recurEvery ? (
          <Button disabled={pending} onClick={() => run(() => apiRequest<InvoiceDetail>('POST', `/api/invoices/${id}/generate-next`, {}), { refresh: false, onDone: (next) => router.push(`/invoices/${next.id}`) })}>Generate next now</Button>
        ) : null}
        <Button
          variant="danger"
          disabled={pending}
          onClick={() => {
            if (window.confirm(`Delete invoice ${invoice.number}? This cannot be undone.`)) void run(() => apiRequest('DELETE', `/api/invoices/${id}`), { refresh: false, onDone: () => { router.push('/invoices'); router.refresh(); } });
          }}
        >
          Delete
        </Button>
      </div>
      {canShare ? (
        <div className="row">
          <Button small onClick={copyLink}>{copied ? 'Copied ✓' : 'Copy payment link'}</Button>
          <Button small onClick={() => window.open(`https://wa.me/${invoice.customer.phone.replace(/\D/g, '')}?text=${encodeURIComponent(message())}`, '_blank', 'noopener')}>WhatsApp</Button>
          <Button small onClick={() => { window.location.href = `mailto:${invoice.customer.email}?subject=${encodeURIComponent(`Invoice ${invoice.number} from ${businessName}`)}&body=${encodeURIComponent(message())}`; }}>Email</Button>
          <LinkButton small href={`/pay/${invoice.publicToken}`}>View as customer</LinkButton>
        </div>
      ) : (
        <p className="faint" style={{ margin: 0, fontSize: 12.5 }}>The payment link works once the invoice is sent.</p>
      )}
    </div>
  );
}

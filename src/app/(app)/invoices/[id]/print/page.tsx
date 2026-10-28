import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/server/auth/current-user';
import { getDb } from '@/server/db/client';
import { orNotFound } from '@/server/http/page-helpers';
import { paymentQrSvg } from '@/server/qr';
import { getBusiness } from '@/server/services/business';
import { getInvoice } from '@/server/services/invoices';
import { idParam } from '@/server/validation/schemas';
import { InvoiceSheet } from '@/components/invoices/InvoiceSheet';
import { PrintButton } from '@/components/invoices/PrintButton';
import { LinkButton } from '@/components/ui/Button';

export const metadata: Metadata = { title: 'Print invoice' };

export default async function PrintInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const parsed = idParam.safeParse((await params).id);
  if (!parsed.success) notFound();
  const user = await requireUser();
  const db = await getDb();
  const [invoice, business] = await Promise.all([orNotFound(getInvoice(db, user.id, parsed.data)), getBusiness(db, user.id)]);
  const qrSvg = await paymentQrSvg(business, invoice.total, invoice.number);
  return (
    <div className="stack">
      <div className="row-between no-print">
        <Link href={`/invoices/${invoice.id}`}>← Back to invoice</Link>
        <div className="row">
          <span className="muted" style={{ fontSize: 13 }}>Style is set when editing the invoice.</span>
          <LinkButton small href={`/invoices/${invoice.id}/edit`}>Change style</LinkButton>
          <PrintButton />
        </div>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <InvoiceSheet invoice={invoice} seller={business} qrSvg={qrSvg} />
      </div>
    </div>
  );
}

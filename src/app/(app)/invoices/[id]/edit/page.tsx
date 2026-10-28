import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requireUser } from '@/server/auth/current-user';
import { getDb } from '@/server/db/client';
import { orNotFound } from '@/server/http/page-helpers';
import { getBusiness } from '@/server/services/business';
import { customerOptions } from '@/server/services/customers';
import { getInvoice } from '@/server/services/invoices';
import { idParam } from '@/server/validation/schemas';
import { InvoiceForm } from '@/components/invoices/InvoiceForm';
import { PageHeader } from '@/components/ui/PageHeader';

export const metadata: Metadata = { title: 'Edit invoice' };

export default async function EditInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const parsed = idParam.safeParse((await params).id);
  if (!parsed.success) notFound();
  const user = await requireUser();
  const db = await getDb();
  const [invoice, business, customers] = await Promise.all([orNotFound(getInvoice(db, user.id, parsed.data)), getBusiness(db, user.id), customerOptions(db, user.id)]);
  return (
    <>
      <PageHeader title={`Edit ${invoice.number}`} />
      <InvoiceForm invoice={invoice} customers={customers} defaults={{ issueDate: invoice.issueDate, dueDate: invoice.dueDate, taxBp: business.defaultTaxBp, style: invoice.style }} />
    </>
  );
}

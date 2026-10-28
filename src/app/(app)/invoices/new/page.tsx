import type { Metadata } from 'next';
import { requireUser } from '@/server/auth/current-user';
import { getDb } from '@/server/db/client';
import { getBusiness } from '@/server/services/business';
import { customerOptions } from '@/server/services/customers';
import { InvoiceForm } from '@/components/invoices/InvoiceForm';
import { PageHeader } from '@/components/ui/PageHeader';
import { addDays, todayIST } from '@/lib/dates';

export const metadata: Metadata = { title: 'New invoice' };

export default async function NewInvoicePage({ searchParams }: { searchParams: Promise<{ customer?: string }> }) {
  const user = await requireUser();
  const db = await getDb();
  const [business, customers, { customer }] = await Promise.all([getBusiness(db, user.id), customerOptions(db, user.id), searchParams]);
  const today = todayIST();
  const preselected = customer && /^\d+$/.test(customer) ? Number(customer) : null;
  return (
    <>
      <PageHeader title="New invoice" subtitle="GST and totals are calculated for you." />
      <InvoiceForm
        customers={customers}
        initialCustomerId={preselected && customers.some((c) => c.id === preselected) ? preselected : null}
        defaults={{ issueDate: today, dueDate: addDays(today, 14), taxBp: business.defaultTaxBp, style: business.template }}
      />
    </>
  );
}

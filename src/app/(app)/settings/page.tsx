import type { Metadata } from 'next';
import { requireUser } from '@/server/auth/current-user';
import { getDb } from '@/server/db/client';
import { getBusiness } from '@/server/services/business';
import { SettingsForm } from '@/components/settings/SettingsForm';
import { PageHeader } from '@/components/ui/PageHeader';

export const metadata: Metadata = { title: 'Business settings' };

export default async function SettingsPage() {
  const user = await requireUser();
  const business = await getBusiness(await getDb(), user.id);
  return (
    <>
      <PageHeader title="Business settings" subtitle="These details appear on every invoice and payment link." />
      <SettingsForm business={business} />
    </>
  );
}

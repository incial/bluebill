import type { ReactNode } from 'react';
import { requireUser } from '@/server/auth/current-user';
import { AppShell } from '@/components/layout/AppShell';

/** Every page under (app) requires a signed-in user; the shell is rendered once here. */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  return <AppShell user={user}>{children}</AppShell>;
}

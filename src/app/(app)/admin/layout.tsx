import type { ReactNode } from 'react';
import { requireAdmin } from '@/server/auth/current-user';

/** Everything under /admin answers 404 to non-admins, so the area's existence is not advertised. */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  await requireAdmin();
  return children;
}

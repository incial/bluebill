import Link from 'next/link';
import type { ReactNode } from 'react';
import type { SessionUser } from '@/types/domain';
import { LinkButton } from '../ui/Button';
import { NavLinks, type NavItem } from './NavLinks';
import { ThemeToggle } from './ThemeToggle';
import { UserMenu } from './UserMenu';

const NAV: NavItem[] = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/invoices', label: 'Invoices' },
  { href: '/customers', label: 'Customers' },
  { href: '/expenses', label: 'Expenses' },
  { href: '/reports', label: 'Reports' },
  { href: '/gst', label: 'GST' },
];

export function Brand() {
  return (
    <Link href="/" className="row" style={{ gap: 9, color: 'var(--text)', textDecoration: 'none' }}>
      <span aria-hidden style={{ width: 30, height: 30, borderRadius: 9, background: 'var(--accent)', color: '#fff', display: 'grid', placeItems: 'center', fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 18 }}>b</span>
      <span style={{ fontFamily: 'var(--font-display)', fontWeight: 600, fontSize: 17 }}>bluebill.</span>
    </Link>
  );
}

export function AppShell({ user, children }: { user: SessionUser; children: ReactNode }) {
  const items = user.role === 'admin' ? [...NAV, { href: '/admin', label: 'Admin' }] : NAV;
  return (
    <>
      <a href="#main" className="sr-only">Skip to content</a>
      <header className="no-print" style={{ borderBottom: '1px solid var(--border)', background: 'var(--bg)', position: 'sticky', top: 0, zIndex: 20 }}>
        <div className="container app-header">
          <Brand />
          <NavLinks items={items} />
          <div className="app-actions">
            <LinkButton small variant="primary" href="/invoices/new">＋ New invoice</LinkButton>
            <ThemeToggle />
            <UserMenu name={user.name} email={user.email} isAdmin={user.role === 'admin'} />
          </div>
        </div>
      </header>
      <main id="main" className="container" style={{ paddingTop: 22, paddingBottom: 64 }}>
        {children}
      </main>
    </>
  );
}

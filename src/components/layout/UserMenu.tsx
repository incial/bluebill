'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { apiRequest } from '@/lib/api-client';
import { Button } from '../ui/Button';

export function UserMenu({ name, email, isAdmin }: { name: string; email: string; isAdmin: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const initials = (name || email).split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('') || '?';

  async function signOut() {
    setBusy(true);
    try {
      await apiRequest('POST', '/api/auth/logout', {});
    } finally {
      router.replace('/login');
      router.refresh();
    }
  }

  return (
    <div style={{ position: 'relative' }}>
      <Button small variant="primary" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label="Account menu" style={{ width: 38, minHeight: 38, padding: 0, borderRadius: 19 }}>
        {initials}
      </Button>
      {open ? (
        <div role="menu" className="card" style={{ position: 'absolute', right: 0, top: 46, width: 260, zIndex: 30, padding: 16, boxShadow: 'var(--shadow)' }}>
          <div style={{ fontWeight: 700 }}>{name || email}</div>
          <div className="muted" style={{ fontSize: 12.5 }}>{email}</div>
          <div className="faint" style={{ fontSize: 11.5, margin: '8px 0 12px' }}>{isAdmin ? 'Administrator · signed in with Google' : 'Signed in with Google'}</div>
          <div className="stack-sm">
            <Link href="/settings" className="btn btn-sm" onClick={() => setOpen(false)}>Business settings</Link>
            {isAdmin ? <Link href="/admin" className="btn btn-sm" onClick={() => setOpen(false)}>Admin dashboard</Link> : null}
            <Button small onClick={signOut} disabled={busy}>{busy ? 'Signing out…' : 'Sign out'}</Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

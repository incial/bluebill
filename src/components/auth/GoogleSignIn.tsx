'use client';

import Script from 'next/script';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiRequest, ApiError } from '@/lib/api-client';
import { Alert } from '../ui/Alert';

interface GoogleId {
  accounts: {
    id: {
      initialize(config: { client_id: string; callback: (response: { credential?: string }) => void; auto_select?: boolean }): void;
      renderButton(element: HTMLElement, options: Record<string, unknown>): void;
    };
  };
}

declare global {
  interface Window {
    google?: GoogleId;
  }
}

/** Renders Google's own sign-in button; the credential it returns is verified on the server, never trusted here. */
export function GoogleSignIn({ clientId, next }: { clientId: string; next: string }) {
  const router = useRouter();
  const buttonRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onCredential = useCallback(
    async (credential: string) => {
      setBusy(true);
      setError(null);
      try {
        await apiRequest('POST', '/api/auth/google', { credential });
        router.replace(next);
        router.refresh();
      } catch (e) {
        setError(e instanceof ApiError ? e.message : 'Sign-in failed. Please try again.');
        setBusy(false);
      }
    },
    [router, next],
  );

  const mount = useCallback(() => {
    const google = window.google;
    if (!google || !buttonRef.current) return;
    google.accounts.id.initialize({ client_id: clientId, callback: (r) => { if (r.credential) void onCredential(r.credential); }, auto_select: false });
    buttonRef.current.innerHTML = '';
    google.accounts.id.renderButton(buttonRef.current, { theme: 'filled_black', size: 'large', shape: 'pill', text: 'continue_with', width: 320 });
  }, [clientId, onCredential]);

  useEffect(() => {
    if (window.google) mount(); // script already loaded (client-side navigation back to /login)
  }, [mount]);

  return (
    <div className="stack">
      <Script src="https://accounts.google.com/gsi/client" strategy="afterInteractive" onReady={mount} />
      <div ref={buttonRef} style={{ minHeight: 44, display: 'flex', justifyContent: 'center' }} aria-busy={busy} />
      {busy ? <p className="muted" style={{ textAlign: 'center', margin: 0 }}>Signing you in…</p> : null}
      {error ? <Alert>{error}</Alert> : null}
    </div>
  );
}

import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/server/auth/current-user';
import { getEnv } from '@/server/env';
import { GoogleSignIn } from '@/components/auth/GoogleSignIn';
import { Brand } from '@/components/layout/AppShell';
import { Alert } from '@/components/ui/Alert';
import { Card } from '@/components/ui/Card';

export const metadata: Metadata = { title: 'Sign in' };

/** Only same-site paths are honoured as the post-login destination (no open redirect). */
function safeNext(value: string | undefined, fallback: string): string {
  return value && value.startsWith('/') && !value.startsWith('//') ? value : fallback;
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; admin?: string }> }) {
  const { next, admin } = await searchParams;
  const wantsAdmin = admin === '1';
  const destination = safeNext(next, wantsAdmin ? '/admin' : '/dashboard');
  const user = await getCurrentUser();
  if (user) redirect(destination);

  const clientId = getEnv().googleClientId;
  return (
    <div className="container" style={{ maxWidth: 460, paddingTop: 'clamp(40px, 10vh, 110px)' }}>
      <div style={{ marginBottom: 18 }}>
        <Brand />
      </div>
      <Card className="stack">
        <div>
          <h1 style={{ fontSize: 30 }}>{wantsAdmin ? 'Admin sign-in' : 'Sign in to Bluebill'}</h1>
          <p className="muted" style={{ margin: '8px 0 0', fontSize: 14 }}>
            {wantsAdmin ? 'Sign in with the Google account that was set up as an administrator.' : 'One tap with your Google account. Your invoices are saved to your account.'}
          </p>
        </div>
        {clientId ? <GoogleSignIn clientId={clientId} next={destination} /> : <Alert>Google sign-in is not configured on this server yet. Set GOOGLE_CLIENT_ID (see the README).</Alert>}
        <p className="faint" style={{ margin: 0, fontSize: 12 }}>Bluebill only uses Google to identify you. It never sees your Google password.</p>
      </Card>
    </div>
  );
}

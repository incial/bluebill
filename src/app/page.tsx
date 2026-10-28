import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/server/auth/current-user';
import { Brand } from '@/components/layout/AppShell';
import { LinkButton } from '@/components/ui/Button';
import { ThemeToggle } from '@/components/layout/ThemeToggle';

const STEPS = [
  ['Create', 'Pick the customer, add the lines. GST and totals are worked out for you, to the paisa.'],
  ['Share', 'Send the payment link on WhatsApp or email. Customers see a clean page with a UPI QR for the exact amount.'],
  ['Get paid', 'Mark it paid, or let the customer tell you they paid. Overdue invoices stand out on your dashboard.'],
  ['File', 'Rate-wise GST workings, input tax credit and profit and loss build up as you go. Export GSTR-1 workings as CSV.'],
] as const;

export default async function HomePage() {
  const user = await getCurrentUser();
  if (user) redirect('/dashboard');
  return (
    <div className="container" style={{ paddingTop: 18, paddingBottom: 80 }}>
      <header className="row-between" style={{ borderBottom: '1px solid var(--border)', paddingBottom: 14 }}>
        <Brand />
        <div className="row">
          <ThemeToggle />
          <LinkButton href="/login" variant="primary" small>Sign in</LinkButton>
        </div>
      </header>

      <section style={{ textAlign: 'center', padding: 'clamp(48px, 9vw, 110px) 0 40px' }}>
        <h1 style={{ fontSize: 'clamp(36px, 7vw, 68px)', lineHeight: 1.04, maxWidth: '14ch', margin: '0 auto' }}>Invoicing made simple. Getting paid, simpler.</h1>
        <p className="muted" style={{ maxWidth: '58ch', margin: '22px auto 0', fontSize: 16.5 }}>
          Most invoicing tools stop at the PDF. Bluebill carries the invoice all the way to the money: a payment link with a UPI QR, automatic overdue tracking, and GST workings that are ready when filing day arrives.
        </p>
        <div className="row" style={{ justifyContent: 'center', marginTop: 30 }}>
          <LinkButton href="/login" variant="primary" className="btn-lg">Start with Google</LinkButton>
        </div>
      </section>

      <section className="grid-auto" style={{ marginTop: 40 }} aria-label="How it works">
        {STEPS.map(([title, text], i) => (
          <div key={title} className="card">
            <div className="num" style={{ color: 'var(--accent)', fontSize: 12, fontWeight: 700 }}>{String(i + 1).padStart(2, '0')}</div>
            <h2 style={{ fontSize: 17, margin: '10px 0 6px' }}>{title}</h2>
            <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>{text}</p>
          </div>
        ))}
      </section>

      <footer className="faint" style={{ textAlign: 'center', marginTop: 64, fontSize: 12.5 }}>
        Sign in uses your Google account only to identify you. <Link href="/login">Sign in</Link>
      </footer>
    </div>
  );
}

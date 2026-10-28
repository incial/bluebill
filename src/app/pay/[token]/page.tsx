import type { Metadata } from 'next';
import { getDb } from '@/server/db/client';
import { orNotFound } from '@/server/http/page-helpers';
import { paymentQrSvg, upiUri } from '@/server/qr';
import { getPublicInvoice } from '@/server/services/public-invoice';
import { ReportPaidButton } from '@/components/public/ReportPaidButton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { basisPointsToPercent, formatINRFixed } from '@/lib/money';
import { prettyDate } from '@/lib/dates';

// A payment link is private to whoever has it: keep it out of search engines and never cache it.
export const metadata: Metadata = { title: 'Invoice', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function PayPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { invoice, seller } = await orNotFound(getPublicInvoice(await getDb(), token));
  const paid = invoice.status === 'paid';
  const qrSvg = await paymentQrSvg(seller, invoice.total, invoice.number);
  const half = basisPointsToPercent(invoice.taxBp / 2);

  return (
    <div style={{ maxWidth: 640, margin: '0 auto', padding: '24px 16px 120px' }}>
      <div className="row-between" style={{ marginBottom: 16 }}>
        <span className="muted" style={{ fontSize: 14 }}>Invoice from <strong style={{ color: 'var(--text)' }}>{seller.name || 'the seller'}</strong></span>
        <StatusBadge status={invoice.displayStatus} />
      </div>

      <div style={{ background: '#fff', color: '#101114', borderRadius: 24, padding: '30px 28px' }}>
        <div className="row-between" style={{ alignItems: 'flex-start' }}>
          <div>
            <div className="num" style={{ fontSize: 36, fontWeight: 600 }}>{formatINRFixed(invoice.total)}</div>
            <div style={{ color: '#6c7079', fontSize: 13, marginTop: 4 }}>Invoice {invoice.number} · due {prettyDate(invoice.dueDate)}</div>
          </div>
          <div style={{ textAlign: 'right', color: '#6c7079', fontSize: 13 }}>Billed to<br /><strong style={{ color: '#101114', fontSize: 14 }}>{invoice.customer.name}</strong></div>
        </div>

        <div style={{ borderTop: '1px solid #ecedef', marginTop: 22 }}>
          {invoice.items.map((i) => (
            <div key={i.position} className="row-between" style={{ padding: '14px 0', borderBottom: '1px solid #ecedef', alignItems: 'baseline' }}>
              <div><div style={{ fontWeight: 600, fontSize: 14 }}>{i.name}</div><div style={{ color: '#6c7079', fontSize: 12 }}>{i.description || `${i.qty} × ${formatINRFixed(i.rate)}`}</div></div>
              <div className="num" style={{ fontWeight: 600 }}>{formatINRFixed(i.amount)}</div>
            </div>
          ))}
        </div>
        <dl style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '8px 20px', margin: '16px 0 0', fontSize: 13.5 }}>
          <dt style={{ color: '#6c7079' }}>Subtotal</dt><dd style={{ margin: 0, textAlign: 'right' }}>{formatINRFixed(invoice.subtotal)}</dd>
          <dt style={{ color: '#6c7079' }}>CGST {half}%</dt><dd style={{ margin: 0, textAlign: 'right' }}>{formatINRFixed(invoice.cgst)}</dd>
          <dt style={{ color: '#6c7079' }}>SGST {half}%</dt><dd style={{ margin: 0, textAlign: 'right' }}>{formatINRFixed(invoice.sgst)}</dd>
          <dt style={{ fontWeight: 700, borderTop: '1px solid #ecedef', paddingTop: 10 }}>{paid ? 'Paid' : 'Total due'}</dt>
          <dd className="num" style={{ margin: 0, textAlign: 'right', fontWeight: 700, fontSize: 20, borderTop: '1px solid #ecedef', paddingTop: 10 }}>{formatINRFixed(invoice.total)}</dd>
        </dl>

        {!paid ? (
          <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', background: '#f1f2f4', borderRadius: 18, padding: 20, marginTop: 24 }}>
            {qrSvg ? (
              <div style={{ textAlign: 'center' }}>
                <div role="img" aria-label="UPI payment QR code" style={{ width: 128, height: 128 }} dangerouslySetInnerHTML={{ __html: qrSvg }} />
                <div style={{ fontSize: 10, color: '#5a5f68', marginTop: 4 }}>Scan to pay</div>
              </div>
            ) : null}
            <div style={{ flex: 1, minWidth: 200, fontSize: 13 }}>
              <div style={{ fontWeight: 700, fontSize: 14 }}>Payment details</div>
              <div style={{ color: '#5a5f68', marginTop: 6 }}>Pay to {seller.accountName || seller.name}</div>
              <dl style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '5px 12px', margin: '8px 0 0' }}>
                {seller.accountNumber ? (<><dt style={{ color: '#5a5f68' }}>A/c No</dt><dd style={{ margin: 0, overflowWrap: 'anywhere' }}>{seller.accountNumber}</dd></>) : null}
                {seller.ifsc ? (<><dt style={{ color: '#5a5f68' }}>IFSC</dt><dd style={{ margin: 0 }}>{seller.ifsc}</dd></>) : null}
                {seller.upi ? (<><dt style={{ color: '#5a5f68' }}>UPI</dt><dd style={{ margin: 0, overflowWrap: 'anywhere' }}>{seller.upi}</dd></>) : null}
              </dl>
            </div>
          </div>
        ) : null}

        {seller.notes.filter((n) => n.label || n.body).map((n) => (
          <div key={n.label + n.body} style={{ marginTop: 18 }}>
            <div style={{ fontWeight: 700, fontSize: 12 }}>{n.label}</div>
            <div style={{ color: '#6c7079', fontSize: 12, whiteSpace: 'pre-line' }}>{n.body}</div>
          </div>
        ))}
        <div style={{ borderTop: '1px solid #ecedef', marginTop: 22, paddingTop: 14, color: '#6c7079', fontSize: 12 }}>Questions? {[seller.email, seller.phone].filter(Boolean).join(' · ')}<br />{seller.footer}</div>
      </div>

      {!paid ? (
        <div className="card" style={{ position: 'sticky', bottom: 12, marginTop: 20, display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 120 }}><div className="muted" style={{ fontSize: 12 }}>Amount due</div><div className="num" style={{ fontSize: 22 }}>{formatINRFixed(invoice.total)}</div></div>
          <ReportPaidButton token={token} alreadyReported={invoice.payReported} />
          {seller.upi ? <a className="btn btn-primary" href={upiUri(seller, invoice.total, invoice.number)}>Pay {formatINRFixed(invoice.total)} with UPI</a> : null}
        </div>
      ) : null}
      <p className="faint" style={{ textAlign: 'center', fontSize: 12, marginTop: 14 }}>Secured by bluebill.</p>
    </div>
  );
}

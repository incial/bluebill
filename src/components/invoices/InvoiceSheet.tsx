import type { BusinessProfile, InvoiceDetail } from '@/types/domain';
import { amountInWords } from '@/lib/number-words';
import { formatINRFixed } from '@/lib/money';
import { basisPointsToPercent } from '@/lib/money';
import { prettyDate } from '@/lib/dates';

/**
 * The printable invoice. One component renders all styles from the same data, so a style can never show different
 * numbers from another. Colours are fixed (not theme variables): paper is white.
 */
type Seller = Pick<BusinessProfile, 'name' | 'address' | 'email' | 'phone' | 'footer' | 'upi' | 'accountName' | 'accountNumber' | 'ifsc' | 'gstin' | 'notes' | 'logo'>;

const INK = '#101114';
const SOFT = '#6c7079';
const RULE = '#e3e5e9';

export function InvoiceSheet({ invoice, seller, qrSvg }: { invoice: InvoiceDetail; seller: Seller; qrSvg: string | null }) {
  const style = invoice.style;
  const gstPercent = basisPointsToPercent(invoice.taxBp);
  const half = basisPointsToPercent(invoice.taxBp / 2);
  const isReceipt = style === 'receipt';
  const paid = invoice.status === 'paid';
  const compact = style === 'compact';

  const title = isReceipt ? (paid ? 'RECEIPT' : 'PAYMENT ADVICE') : 'INVOICE';

  return (
    <article
      id="printsheet"
      style={{ background: '#fff', color: INK, width: 794, maxWidth: '100%', minHeight: 1123, margin: '0 auto', padding: compact ? '36px 40px' : '56px 52px', boxShadow: 'var(--shadow)', fontFamily: 'Helvetica, Arial, sans-serif', fontSize: compact ? 12 : 13, lineHeight: 1.5 }}
    >
      <header style={{ display: 'flex', justifyContent: 'space-between', gap: 24, borderBottom: `2px solid ${style === 'standard' ? '#1b5cff' : INK}`, paddingBottom: 18 }}>
        <div>
          {seller.logo ? (
            // eslint-disable-next-line @next/next/no-img-element -- a data: URL logo stored with the business; next/image cannot optimise it
            <img src={seller.logo} alt={`${seller.name} logo`} style={{ maxHeight: 54, maxWidth: 180, objectFit: 'contain', display: 'block', marginBottom: 8 }} />
          ) : null}
          <div style={{ fontSize: 20, fontWeight: 700 }}>{seller.name || 'Your business'}</div>
          <div style={{ color: SOFT, whiteSpace: 'pre-line' }}>{seller.address}</div>
          <div style={{ color: SOFT }}>{[seller.email, seller.phone].filter(Boolean).join(' · ')}</div>
          {seller.gstin ? <div style={{ fontWeight: 600, marginTop: 4 }}>GSTIN {seller.gstin}</div> : null}
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 26, letterSpacing: '.14em', fontWeight: 700, color: style === 'standard' ? '#1b5cff' : INK }}>{title}</div>
          <div style={{ marginTop: 6 }}>No. <strong>{invoice.number}</strong></div>
          <div style={{ color: SOFT }}>Issued {prettyDate(invoice.issueDate)}</div>
          {isReceipt && paid && invoice.paidOn ? <div style={{ color: SOFT }}>Received {prettyDate(invoice.paidOn)}</div> : <div style={{ color: SOFT }}>Due {prettyDate(invoice.dueDate)}</div>}
        </div>
      </header>

      <section style={{ margin: '22px 0' }}>
        <div style={{ color: SOFT, fontSize: 11, letterSpacing: '.08em', textTransform: 'uppercase' }}>{isReceipt ? (paid ? 'Received from' : 'Payable by') : 'Billed to'}</div>
        <div style={{ fontSize: 15, fontWeight: 700 }}>{invoice.customer.name}</div>
        <div style={{ color: SOFT, whiteSpace: 'pre-line' }}>{[invoice.customer.address, invoice.customer.contact, invoice.customer.email, invoice.customer.phone].filter(Boolean).join('\n')}</div>
        {invoice.customer.gstin ? <div style={{ fontWeight: 600 }}>GSTIN {invoice.customer.gstin}</div> : null}
      </section>

      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ background: compact ? 'transparent' : '#f4f5f7', textAlign: 'left' }}>
            <th style={{ padding: '9px 8px', width: 28 }}>#</th>
            <th style={{ padding: '9px 8px' }}>Item</th>
            <th style={{ padding: '9px 8px', textAlign: 'right' }}>Qty</th>
            <th style={{ padding: '9px 8px', textAlign: 'right' }}>Rate</th>
            <th style={{ padding: '9px 8px', textAlign: 'right' }}>Amount</th>
          </tr>
        </thead>
        <tbody>
          {invoice.items.map((item, i) => (
            <tr key={item.position} style={{ borderBottom: `1px solid ${RULE}` }}>
              <td style={{ padding: '9px 8px', color: SOFT }}>{i + 1}</td>
              <td style={{ padding: '9px 8px' }}>
                <div style={{ fontWeight: 600 }}>{item.name}</div>
                {item.description ? <div style={{ color: SOFT, fontSize: 11.5 }}>{item.description}</div> : null}
              </td>
              <td style={{ padding: '9px 8px', textAlign: 'right' }}>{item.qty}</td>
              <td style={{ padding: '9px 8px', textAlign: 'right' }}>{formatINRFixed(item.rate)}</td>
              <td style={{ padding: '9px 8px', textAlign: 'right', fontWeight: 600 }}>{formatINRFixed(item.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <section style={{ display: 'flex', justifyContent: 'space-between', gap: 24, marginTop: 18, flexWrap: 'wrap' }}>
        <div style={{ maxWidth: 380 }}>
          <div style={{ color: SOFT, fontSize: 11, letterSpacing: '.08em', textTransform: 'uppercase' }}>Amount in words</div>
          <div style={{ fontStyle: 'italic' }}>{amountInWords(invoice.total)}</div>
        </div>
        <dl style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '5px 28px', margin: 0, minWidth: 260 }}>
          <dt style={{ color: SOFT }}>Subtotal</dt><dd style={{ margin: 0, textAlign: 'right' }}>{formatINRFixed(invoice.subtotal)}</dd>
          <dt style={{ color: SOFT }}>CGST {half}%</dt><dd style={{ margin: 0, textAlign: 'right' }}>{formatINRFixed(invoice.cgst)}</dd>
          <dt style={{ color: SOFT }}>SGST {half}%</dt><dd style={{ margin: 0, textAlign: 'right' }}>{formatINRFixed(invoice.sgst)}</dd>
          <dt style={{ color: SOFT }}>GST {gstPercent}%</dt><dd style={{ margin: 0, textAlign: 'right' }}>{formatINRFixed(invoice.taxAmount)}</dd>
          <dt style={{ fontWeight: 700, borderTop: `1px solid ${INK}`, paddingTop: 7, fontSize: 15 }}>{isReceipt && paid ? 'Total received' : 'Total due'}</dt>
          <dd style={{ margin: 0, textAlign: 'right', fontWeight: 700, borderTop: `1px solid ${INK}`, paddingTop: 7, fontSize: 17 }}>{formatINRFixed(invoice.total)}</dd>
        </dl>
      </section>

      {!paid ? (
        <section style={{ display: 'flex', gap: 22, marginTop: 28, padding: 18, background: '#f4f5f7', borderRadius: 12, alignItems: 'flex-start' }}>
          {qrSvg ? (
            <div style={{ width: 116, flexShrink: 0 }}>
              <div role="img" aria-label="UPI payment QR code" style={{ width: 116, height: 116 }} dangerouslySetInnerHTML={{ __html: qrSvg }} />
              <div style={{ textAlign: 'center', fontSize: 10, color: SOFT, marginTop: 4 }}>Scan to pay {formatINRFixed(invoice.total)}</div>
            </div>
          ) : null}
          <div>
            <div style={{ fontWeight: 700 }}>Payment details</div>
            <div style={{ color: SOFT }}>Pay to {seller.accountName || seller.name}</div>
            <div style={{ marginTop: 6 }}>{seller.accountNumber ? <>A/c No <strong>{seller.accountNumber}</strong><br /></> : null}{seller.ifsc ? <>IFSC <strong>{seller.ifsc}</strong><br /></> : null}{seller.upi ? <>UPI <strong>{seller.upi}</strong></> : null}</div>
          </div>
        </section>
      ) : (
        <p style={{ marginTop: 28, color: SOFT }}>Received with thanks. This {isReceipt ? 'receipt' : 'invoice'} is settled in full{invoice.paidOn ? ` on ${prettyDate(invoice.paidOn)}` : ''}.</p>
      )}

      {seller.notes.filter((n) => n.label || n.body).map((n) => (
        <section key={n.label + n.body} style={{ marginTop: 18 }}>
          <div style={{ fontWeight: 700, fontSize: 12 }}>{n.label}</div>
          <div style={{ color: SOFT, fontSize: 12, whiteSpace: 'pre-line' }}>{n.body}</div>
        </section>
      ))}

      <footer style={{ marginTop: 34, paddingTop: 12, borderTop: `1px solid ${RULE}`, color: SOFT, fontSize: 11.5 }}>{seller.footer || `Thank you for your business. ${seller.name}`}</footer>
    </article>
  );
}

'use client';

import { useState, type ChangeEvent, type FormEvent } from 'react';
import { ApiError, apiRequest } from '@/lib/api-client';
import { useAction } from '@/lib/hooks/use-action';
import { INVOICE_STYLES } from '@/lib/constants';
import { basisPointsToPercent } from '@/lib/money';
import type { BusinessProfile, InvoiceStyle } from '@/types/domain';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Field } from '../ui/Field';

const MAX_LOGO_BYTES = 250_000;

export function SettingsForm({ business }: { business: BusinessProfile }) {
  const { run, pending, error } = useAction();
  const [v, setV] = useState({ ...business, taxPercent: basisPointsToPercent(business.defaultTaxBp) });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const set = (patch: Partial<typeof v>) => { setV((x) => ({ ...x, ...patch })); setSaved(false); };

  function onLogo(e: ChangeEvent<HTMLInputElement>) {
    setLogoError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) { setLogoError('Use a PNG, JPEG, WebP or GIF image.'); return; }
    if (file.size > MAX_LOGO_BYTES) { setLogoError('The logo must be under 250 KB.'); return; }
    const reader = new FileReader();
    reader.onload = () => set({ logo: String(reader.result) });
    reader.readAsDataURL(file);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setFieldErrors({});
    const pct = Number(v.taxPercent);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) { setFieldErrors({ defaultTaxBp: 'Enter a rate between 0 and 100' }); return; }
    const { taxPercent: _t, nextInvoiceNumber: _n, ...rest } = v;
    const result = await run(async () => {
      try {
        return await apiRequest('PUT', '/api/business', { ...rest, defaultTaxBp: Math.round(pct * 100) });
      } catch (err) {
        if (err instanceof ApiError) setFieldErrors(err.fieldErrors);
        throw err;
      }
    });
    if (result) setSaved(true);
  }

  return (
    <form className="stack" onSubmit={submit} noValidate>
      {error ? <Alert>{error}</Alert> : null}
      {saved ? <Alert kind="ok">Settings saved.</Alert> : null}

      <Card title="Business">
        <div className="stack">
          <div className="form-grid">
            <Field label="Business name" htmlFor="b-name"><input id="b-name" className="input" value={v.name} onChange={(e) => set({ name: e.target.value })} maxLength={200} /></Field>
            <Field label="Email" htmlFor="b-email"><input id="b-email" type="email" className="input" value={v.email} onChange={(e) => set({ email: e.target.value })} /></Field>
            <Field label="Phone" htmlFor="b-phone"><input id="b-phone" className="input" value={v.phone} onChange={(e) => set({ phone: e.target.value })} /></Field>
            <Field label="Your GSTIN" htmlFor="b-gstin" error={fieldErrors.gstin} hint="Printed on invoices"><input id="b-gstin" className="input" value={v.gstin} onChange={(e) => set({ gstin: e.target.value.toUpperCase() })} maxLength={15} /></Field>
          </div>
          <Field label="Address" htmlFor="b-address"><textarea id="b-address" className="textarea" value={v.address} onChange={(e) => set({ address: e.target.value })} /></Field>
          <Field label="Invoice footer" htmlFor="b-footer"><input id="b-footer" className="input" value={v.footer} onChange={(e) => set({ footer: e.target.value })} maxLength={1000} /></Field>
          <div className="row">
            {v.logo ? (
              // eslint-disable-next-line @next/next/no-img-element -- local data: URL preview
              <img src={v.logo} alt="Current logo" style={{ height: 48, maxWidth: 160, objectFit: 'contain', background: '#fff', borderRadius: 8, padding: 4 }} />
            ) : null}
            <div className="field">
              <label htmlFor="b-logo">Logo (PNG, JPEG, WebP or GIF, under 250 KB)</label>
              <input id="b-logo" type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={onLogo} />
              {logoError || fieldErrors.logo ? <span className="field-error">{logoError ?? fieldErrors.logo}</span> : null}
            </div>
            {v.logo ? <Button small onClick={() => set({ logo: '' })}>Remove logo</Button> : null}
          </div>
        </div>
      </Card>

      <Card title="Getting paid">
        <div className="form-grid">
          <Field label="UPI id" htmlFor="b-upi" hint="Used for the payment QR"><input id="b-upi" className="input" value={v.upi} onChange={(e) => set({ upi: e.target.value })} placeholder="name@bank" /></Field>
          <Field label="Account name" htmlFor="b-accname"><input id="b-accname" className="input" value={v.accountName} onChange={(e) => set({ accountName: e.target.value })} /></Field>
          <Field label="Account number" htmlFor="b-accno"><input id="b-accno" className="input" value={v.accountNumber} onChange={(e) => set({ accountNumber: e.target.value })} /></Field>
          <Field label="IFSC" htmlFor="b-ifsc"><input id="b-ifsc" className="input" value={v.ifsc} onChange={(e) => set({ ifsc: e.target.value.toUpperCase() })} /></Field>
        </div>
      </Card>

      <Card title="Invoice defaults">
        <div className="form-grid">
          <Field label="Invoice prefix" htmlFor="b-prefix" error={fieldErrors.invoicePrefix} hint={`Next number: ${v.invoicePrefix}-${business.nextInvoiceNumber}`}><input id="b-prefix" className="input" value={v.invoicePrefix} onChange={(e) => set({ invoicePrefix: e.target.value })} maxLength={20} /></Field>
          <Field label="Default GST rate (%)" htmlFor="b-tax" error={fieldErrors.defaultTaxBp}><input id="b-tax" className="input" inputMode="decimal" value={v.taxPercent} onChange={(e) => set({ taxPercent: e.target.value })} /></Field>
          <Field label="Default style" htmlFor="b-style">
            <select id="b-style" className="select" value={v.template} onChange={(e) => set({ template: e.target.value as InvoiceStyle })}>
              {INVOICE_STYLES.map((s) => <option key={s} value={s}>{s[0]?.toUpperCase()}{s.slice(1)}</option>)}
            </select>
          </Field>
        </div>
      </Card>

      <Card title="Notes printed on invoices" actions={<Button small onClick={() => set({ notes: [...v.notes, { label: '', body: '' }] })} disabled={v.notes.length >= 20}>＋ Add note</Button>}>
        <div className="stack">
          {v.notes.length === 0 ? <p className="muted" style={{ margin: 0 }}>Add terms and conditions, bank notes or anything else you want on every invoice.</p> : null}
          {v.notes.map((n, i) => (
            <div key={i} className="stack-sm">
              <div className="row" style={{ alignItems: 'flex-end' }}>
                <Field label="Heading" htmlFor={`n-label-${i}`}><input id={`n-label-${i}`} className="input" value={n.label} onChange={(e) => set({ notes: v.notes.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} maxLength={200} /></Field>
                <Button small variant="danger" onClick={() => set({ notes: v.notes.filter((_, j) => j !== i) })}>Remove</Button>
              </div>
              <textarea aria-label={`Note ${i + 1} text`} className="textarea" value={n.body} onChange={(e) => set({ notes: v.notes.map((x, j) => (j === i ? { ...x, body: e.target.value } : x)) })} />
            </div>
          ))}
        </div>
      </Card>

      <div><Button type="submit" variant="primary" disabled={pending}>{pending ? 'Saving…' : 'Save settings'}</Button></div>
    </form>
  );
}

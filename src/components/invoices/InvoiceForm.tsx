'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ApiError, apiRequest } from '@/lib/api-client';
import { basisPointsToPercent, formatINRFixed, paiseToInput, parseRupees } from '@/lib/money';
import { hasValidQtyPrecision } from '@/lib/invoice-math';
import { RECURRENCES, INVOICE_STYLES } from '@/lib/constants';
import type { Customer, InvoiceDetail, InvoiceStyle, Recurrence } from '@/types/domain';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Field } from '../ui/Field';
import { LineItemsEditor, newItem, type ItemDraft } from './LineItemsEditor';

interface Calculation {
  lineAmounts: number[];
  subtotal: number;
  taxAmount: number;
  cgst: number;
  sgst: number;
  total: number;
  totalInWords: string;
}

export interface InvoiceFormDefaults {
  issueDate: string;
  dueDate: string;
  taxBp: number;
  style: InvoiceStyle;
}

interface Props {
  invoice?: InvoiceDetail;
  defaults: InvoiceFormDefaults;
  customers: { id: number; name: string }[];
  initialCustomerId?: number | null;
}

const blankCustomer = { name: '', contact: '', email: '', phone: '', address: '', gstin: '' };

function toDrafts(invoice: InvoiceDetail | undefined): ItemDraft[] {
  if (!invoice) return [newItem()];
  return invoice.items.map((i) => ({ key: crypto.randomUUID(), name: i.name, description: i.description, qty: String(i.qty), rate: paiseToInput(i.rate) }));
}

export function InvoiceForm({ invoice, defaults, customers, initialCustomerId = null }: Props) {
  const router = useRouter();
  const editing = Boolean(invoice);

  const [customerId, setCustomerId] = useState<number | null>(invoice?.customerId ?? initialCustomerId);
  const [customer, setCustomer] = useState<Omit<Customer, 'id'>>(invoice?.customer ?? blankCustomer);
  const [saveCustomer, setSaveCustomer] = useState(!editing);
  const [number, setNumber] = useState(invoice?.number ?? '');
  const [issueDate, setIssueDate] = useState(invoice?.issueDate ?? defaults.issueDate);
  const [dueDate, setDueDate] = useState(invoice?.dueDate ?? defaults.dueDate);
  const [taxPercent, setTaxPercent] = useState(basisPointsToPercent(invoice?.taxBp ?? defaults.taxBp));
  const [style, setStyle] = useState<InvoiceStyle>(invoice?.style ?? defaults.style);
  const [recurEvery, setRecurEvery] = useState<Recurrence | ''>(invoice?.recurEvery ?? '');
  const [items, setItems] = useState<ItemDraft[]>(() => toDrafts(invoice));
  const [calcResult, setCalcResult] = useState<{ key: string; value: Calculation } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const taxBp = useMemo(() => {
    const n = Number(taxPercent);
    return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 100) : null;
  }, [taxPercent]);

  /** Items as the API wants them (paise, numeric qty), or null while any line is incomplete. */
  const parsedItems = useMemo(() => {
    const out: { name: string; description: string; qty: number; rate: number }[] = [];
    for (const it of items) {
      const qty = Number(it.qty);
      const rate = parseRupees(it.rate === '' ? '0' : it.rate);
      if (!it.name.trim() || !Number.isFinite(qty) || qty <= 0 || !hasValidQtyPrecision(qty) || rate === null) return null;
      out.push({ name: it.name.trim(), description: it.description.trim(), qty, rate });
    }
    return out;
  }, [items]);

  // Totals always come from the server (single source of truth); the form only asks and displays. A result is shown
  // only while it still matches what is currently typed, so stale totals never linger.
  const calcKey = parsedItems && taxBp !== null ? JSON.stringify([taxBp, parsedItems.map(({ qty, rate }) => [qty, rate])]) : null;
  useEffect(() => {
    if (!calcKey) return;
    const controller = new AbortController();
    const [bp, lines] = JSON.parse(calcKey) as [number, [number, number][]];
    const timer = setTimeout(() => {
      apiRequest<Calculation>('POST', '/api/calculations/invoice', { taxBp: bp, items: lines.map(([qty, rate]) => ({ qty, rate })) }, controller.signal)
        .then((value) => setCalcResult({ key: calcKey, value }))
        .catch(() => undefined);
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [calcKey]);
  const calc = calcResult && calcResult.key === calcKey ? calcResult.value : null;

  async function pickCustomer(value: string) {
    if (!value) { setCustomerId(null); setCustomer(blankCustomer); setSaveCustomer(true); return; }
    const id = Number(value);
    setCustomerId(id);
    setSaveCustomer(false);
    try {
      const { id: _id, ...details } = await apiRequest<Customer>('GET', `/api/customers/${id}`);
      setCustomer(details);
    } catch (e) {
      setFormError(e instanceof ApiError ? e.message : 'Could not load that customer.');
    }
  }

  async function submit(event: FormEvent, status: 'draft' | 'sent') {
    event.preventDefault();
    setErrors({});
    setFormError(null);
    if (!parsedItems) { setFormError('Check the line items: every item needs a name, a quantity above zero and a valid rate.'); return; }
    if (taxBp === null) { setErrors({ taxBp: 'Enter a rate between 0 and 100' }); return; }
    setSaving(true);
    const body = {
      ...(number.trim() ? { number: number.trim() } : {}),
      customerId, saveCustomer: customerId === null && saveCustomer, customer, issueDate, dueDate, taxBp, status, style,
      recurEvery: recurEvery || null, items: parsedItems,
    };
    try {
      const saved = editing ? await apiRequest<InvoiceDetail>('PUT', `/api/invoices/${invoice?.id}`, body) : await apiRequest<InvoiceDetail>('POST', '/api/invoices', body);
      router.push(`/invoices/${saved.id}`);
      router.refresh();
    } catch (e) {
      if (e instanceof ApiError) { setErrors(e.fieldErrors); setFormError(e.message); } else setFormError('Something went wrong. Please try again.');
      setSaving(false);
    }
  }

  const setC = (patch: Partial<Omit<Customer, 'id'>>) => setCustomer((c) => ({ ...c, ...patch }));

  return (
    <form className="stack" onSubmit={(e) => void submit(e, 'sent')} noValidate>
      {formError ? <Alert>{formError}</Alert> : null}

      <Card title="Customer">
        <div className="stack">
          <Field label="Saved customer" htmlFor="customer-pick">
            <select id="customer-pick" className="select" value={customerId ?? ''} onChange={(e) => void pickCustomer(e.target.value)}>
              <option value="">New customer…</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <div className="form-grid">
            <Field label="Name" htmlFor="c-name" error={errors['customer.name']}><input id="c-name" className="input" value={customer.name} onChange={(e) => setC({ name: e.target.value })} maxLength={200} /></Field>
            <Field label="Contact person" htmlFor="c-contact"><input id="c-contact" className="input" value={customer.contact} onChange={(e) => setC({ contact: e.target.value })} /></Field>
            <Field label="Email" htmlFor="c-email"><input id="c-email" type="email" className="input" value={customer.email} onChange={(e) => setC({ email: e.target.value })} /></Field>
            <Field label="Phone" htmlFor="c-phone"><input id="c-phone" className="input" value={customer.phone} onChange={(e) => setC({ phone: e.target.value })} /></Field>
            <Field label="GSTIN (optional)" htmlFor="c-gstin" error={errors['customer.gstin']}><input id="c-gstin" className="input" value={customer.gstin} onChange={(e) => setC({ gstin: e.target.value.toUpperCase() })} maxLength={15} /></Field>
          </div>
          <Field label="Address" htmlFor="c-address"><textarea id="c-address" className="textarea" value={customer.address} onChange={(e) => setC({ address: e.target.value })} /></Field>
          {customerId === null ? (
            <label className="row" style={{ gap: 8, fontSize: 13 }}>
              <input type="checkbox" checked={saveCustomer} onChange={(e) => setSaveCustomer(e.target.checked)} /> Save this customer for next time
            </label>
          ) : null}
        </div>
      </Card>

      <Card title="Invoice details">
        <div className="form-grid">
          <Field label="Invoice number" htmlFor="number" hint={editing ? undefined : 'Leave empty to number automatically'}>
            <input id="number" className="input" value={number} onChange={(e) => setNumber(e.target.value)} placeholder="Automatic" maxLength={60} />
          </Field>
          <Field label="Issued" htmlFor="issue" error={errors.issueDate}><input id="issue" type="date" className="input" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} /></Field>
          <Field label="Due" htmlFor="due" error={errors.dueDate}><input id="due" type="date" className="input" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
          <Field label="GST rate (%)" htmlFor="tax" error={errors.taxBp}><input id="tax" className="input" inputMode="decimal" value={taxPercent} onChange={(e) => setTaxPercent(e.target.value)} /></Field>
          <Field label="Style" htmlFor="style">
            <select id="style" className="select" value={style} onChange={(e) => setStyle(e.target.value as InvoiceStyle)}>
              {INVOICE_STYLES.map((s) => <option key={s} value={s}>{s[0]?.toUpperCase()}{s.slice(1)}</option>)}
            </select>
          </Field>
          <Field label="Repeats" htmlFor="recur">
            <select id="recur" className="select" value={recurEvery} onChange={(e) => setRecurEvery(e.target.value as Recurrence | '')}>
              <option value="">Does not repeat</option>
              {RECURRENCES.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </Field>
        </div>
      </Card>

      <Card title="Line items">
        <LineItemsEditor items={items} lineAmounts={calc?.lineAmounts ?? null} errors={errors} onChange={setItems} />
      </Card>

      <Card title="Totals">
        <dl style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '8px 24px', margin: 0, maxWidth: 420, marginLeft: 'auto' }} aria-live="polite">
          <dt className="muted">Subtotal</dt><dd className="num" style={{ margin: 0, textAlign: 'right' }}>{calc ? formatINRFixed(calc.subtotal) : '—'}</dd>
          <dt className="muted">CGST ({taxBp === null ? '—' : taxBp / 200}%)</dt><dd className="num" style={{ margin: 0, textAlign: 'right' }}>{calc ? formatINRFixed(calc.cgst) : '—'}</dd>
          <dt className="muted">SGST ({taxBp === null ? '—' : taxBp / 200}%)</dt><dd className="num" style={{ margin: 0, textAlign: 'right' }}>{calc ? formatINRFixed(calc.sgst) : '—'}</dd>
          <dt style={{ fontWeight: 700 }}>Total</dt><dd className="num" style={{ margin: 0, textAlign: 'right', fontWeight: 700, fontSize: 20 }}>{calc ? formatINRFixed(calc.total) : '—'}</dd>
        </dl>
        {calc ? <p className="faint" style={{ textAlign: 'right', fontSize: 12, margin: '10px 0 0' }}>{calc.totalInWords}</p> : null}
      </Card>

      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <Button onClick={() => router.back()} disabled={saving}>Cancel</Button>
        {!invoice || invoice.status === 'draft' ? <Button disabled={saving} onClick={(e) => void submit(e, 'draft')}>Save as draft</Button> : null}
        <Button type="submit" variant="primary" disabled={saving}>
          {saving ? 'Saving…' : !invoice ? 'Create invoice' : invoice.status === 'draft' ? 'Save and send' : 'Save changes'}
        </Button>
      </div>
    </form>
  );
}

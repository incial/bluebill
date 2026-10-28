'use client';

import { useState, type FormEvent } from 'react';
import { ApiError, apiRequest } from '@/lib/api-client';
import { useAction } from '@/lib/hooks/use-action';
import { parseRupees } from '@/lib/money';
import { EXPENSE_CATEGORIES, type ExpenseCategory } from '@/types/domain';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';

export function ExpenseForm({ today }: { today: string }) {
  const { run, pending, error } = useAction();
  const [date, setDate] = useState(today);
  const [category, setCategory] = useState<ExpenseCategory>('Software');
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [gst, setGst] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [localError, setLocalError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setFieldErrors({});
    setLocalError(null);
    const amountPaise = parseRupees(amount);
    const gstPaise = gst.trim() === '' ? 0 : parseRupees(gst);
    if (!amountPaise) { setLocalError('Enter the amount before GST, above zero.'); return; }
    if (gstPaise === null) { setLocalError('GST paid must be a valid amount.'); return; }
    const result = await run(async () => {
      try {
        return await apiRequest('POST', '/api/expenses', { date, category, name, amount: amountPaise, gst: gstPaise });
      } catch (err) {
        if (err instanceof ApiError) setFieldErrors(err.fieldErrors);
        throw err;
      }
    });
    if (result) { setName(''); setAmount(''); setGst(''); }
  }

  return (
    <form className="stack" onSubmit={submit} noValidate>
      {error || localError ? <Alert>{localError ?? error}</Alert> : null}
      <div className="form-grid">
        <Field label="Date" htmlFor="ex-date" error={fieldErrors.date}><input id="ex-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Category" htmlFor="ex-cat">
          <select id="ex-cat" className="select" value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory)}>
            {EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </Field>
        <Field label="Description" htmlFor="ex-name"><input id="ex-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={300} /></Field>
        <Field label="Amount before GST (₹)" htmlFor="ex-amount" error={fieldErrors.amount}><input id="ex-amount" className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label="GST paid (₹)" htmlFor="ex-gst" hint="Counts as input tax credit"><input id="ex-gst" className="input" inputMode="decimal" value={gst} onChange={(e) => setGst(e.target.value)} /></Field>
      </div>
      <div><Button type="submit" variant="primary" disabled={pending}>{pending ? 'Adding…' : 'Add expense'}</Button></div>
    </form>
  );
}

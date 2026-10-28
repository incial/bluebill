'use client';

import { useState, type FormEvent } from 'react';
import { ApiError, apiRequest } from '@/lib/api-client';
import { useAction } from '@/lib/hooks/use-action';
import type { Customer } from '@/types/domain';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';

const EMPTY = { name: '', contact: '', email: '', phone: '', address: '', gstin: '' };

export function CustomerForm({ customer }: { customer?: Customer }) {
  const { run, pending, error } = useAction();
  const [values, setValues] = useState<Omit<Customer, 'id'>>(customer ? { name: customer.name, contact: customer.contact, email: customer.email, phone: customer.phone, address: customer.address, gstin: customer.gstin } : EMPTY);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const set = (patch: Partial<typeof values>) => { setValues((v) => ({ ...v, ...patch })); setSaved(false); };

  async function submit(e: FormEvent) {
    e.preventDefault();
    setFieldErrors({});
    const result = await run(async () => {
      try {
        return customer ? await apiRequest('PUT', `/api/customers/${customer.id}`, values) : await apiRequest('POST', '/api/customers', values);
      } catch (err) {
        if (err instanceof ApiError) setFieldErrors(err.fieldErrors);
        throw err;
      }
    });
    if (result) { setSaved(true); if (!customer) setValues(EMPTY); }
  }

  return (
    <form className="stack" onSubmit={submit} noValidate>
      {error ? <Alert>{error}</Alert> : null}
      {saved ? <Alert kind="ok">{customer ? 'Customer updated.' : 'Customer added.'}</Alert> : null}
      <div className="form-grid">
        <Field label="Name" htmlFor="cu-name" error={fieldErrors.name}><input id="cu-name" className="input" value={values.name} onChange={(e) => set({ name: e.target.value })} maxLength={200} /></Field>
        <Field label="Contact person" htmlFor="cu-contact"><input id="cu-contact" className="input" value={values.contact} onChange={(e) => set({ contact: e.target.value })} /></Field>
        <Field label="Email" htmlFor="cu-email"><input id="cu-email" type="email" className="input" value={values.email} onChange={(e) => set({ email: e.target.value })} /></Field>
        <Field label="Phone" htmlFor="cu-phone"><input id="cu-phone" className="input" value={values.phone} onChange={(e) => set({ phone: e.target.value })} /></Field>
        <Field label="GSTIN (optional)" htmlFor="cu-gstin" error={fieldErrors.gstin}><input id="cu-gstin" className="input" value={values.gstin} onChange={(e) => set({ gstin: e.target.value.toUpperCase() })} maxLength={15} /></Field>
      </div>
      <Field label="Address" htmlFor="cu-address"><textarea id="cu-address" className="textarea" value={values.address} onChange={(e) => set({ address: e.target.value })} /></Field>
      <div><Button type="submit" variant="primary" disabled={pending}>{pending ? 'Saving…' : customer ? 'Save changes' : 'Add customer'}</Button></div>
    </form>
  );
}

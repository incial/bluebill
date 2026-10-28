'use client';

import { useState } from 'react';
import { apiRequest } from '@/lib/api-client';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';

export function ReportPaidButton({ token, alreadyReported }: { token: string; alreadyReported: boolean }) {
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>(alreadyReported ? 'done' : 'idle');
  async function send() {
    setState('sending');
    try {
      await apiRequest('POST', `/api/public/invoices/${encodeURIComponent(token)}/report-paid`, {});
      setState('done');
    } catch {
      setState('error');
    }
  }
  if (state === 'done') return <p className="muted" style={{ margin: 0, fontSize: 13 }}>Thanks, the sender has been told you have paid.</p>;
  return (
    <div className="stack-sm">
      <Button onClick={send} disabled={state === 'sending'}>{state === 'sending' ? 'Sending…' : 'I have paid'}</Button>
      {state === 'error' ? <Alert>Could not send that. Please try again.</Alert> : null}
    </div>
  );
}

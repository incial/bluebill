'use client';

import { apiRequest } from '@/lib/api-client';
import { useAction } from '@/lib/hooks/use-action';
import type { ReturnType } from '@/types/domain';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';

export function FilingToggle({ period, type, filed }: { period: string; type: ReturnType; filed: boolean }) {
  const { run, pending, error } = useAction();
  return (
    <div>
      <Button small disabled={pending} onClick={() => run(() => apiRequest('PUT', '/api/business/filings', { period, type, filed: !filed }))}>
        {filed ? 'Mark as not filed' : 'Mark as filed'}
      </Button>
      {error ? <Alert>{error}</Alert> : null}
    </div>
  );
}

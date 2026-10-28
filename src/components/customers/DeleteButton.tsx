'use client';

import { useRouter } from 'next/navigation';
import { apiRequest } from '@/lib/api-client';
import { useAction } from '@/lib/hooks/use-action';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';

/** Deletes a record through the API after a confirmation. Used for customers and expenses. */
export function DeleteButton({ endpoint, what, redirectTo, small = true }: { endpoint: string; what: string; redirectTo?: string; small?: boolean }) {
  const router = useRouter();
  const { run, pending, error } = useAction();
  return (
    <span>
      <Button
        small={small}
        variant="danger"
        disabled={pending}
        onClick={() => {
          if (!window.confirm(`Delete ${what}?`)) return;
          void run(() => apiRequest('DELETE', endpoint), { refresh: !redirectTo, onDone: () => { if (redirectTo) { router.push(redirectTo); router.refresh(); } } });
        }}
      >
        Delete
      </Button>
      {error ? <Alert>{error}</Alert> : null}
    </span>
  );
}

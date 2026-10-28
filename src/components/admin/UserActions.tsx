'use client';

import { apiRequest } from '@/lib/api-client';
import { useAction } from '@/lib/hooks/use-action';
import type { AccountStatus, Role } from '@/types/domain';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';

export function UserActions({ id, email, role, status, isSelf }: { id: number; email: string; role: Role; status: AccountStatus; isSelf: boolean }) {
  const { run, pending, error } = useAction();
  if (isSelf) return <span className="faint" style={{ fontSize: 12 }}>You</span>;
  const patch = (body: { role?: Role; status?: AccountStatus }) => run(() => apiRequest('PATCH', `/api/admin/users/${id}`, body));
  return (
    <div>
      <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
        <Button small disabled={pending} onClick={() => patch({ role: role === 'admin' ? 'user' : 'admin' })}>{role === 'admin' ? 'Remove admin' : 'Make admin'}</Button>
        {status === 'suspended' ? (
          <Button small disabled={pending} onClick={() => patch({ status: 'active' })}>Reactivate</Button>
        ) : (
          <Button small variant="danger" disabled={pending} onClick={() => { if (window.confirm(`Suspend ${email}? They will be signed out and unable to sign in until reactivated.`)) void patch({ status: 'suspended' }); }}>Suspend</Button>
        )}
      </div>
      {error ? <Alert>{error}</Alert> : null}
    </div>
  );
}

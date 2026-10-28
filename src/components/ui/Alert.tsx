import type { ReactNode } from 'react';
import { cx } from './cx';

export function Alert({ kind = 'error', children }: { kind?: 'error' | 'ok' | 'info'; children: ReactNode }) {
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className={cx('alert', kind === 'error' && 'alert-error', kind === 'ok' && 'alert-ok')}>
      {children}
    </div>
  );
}

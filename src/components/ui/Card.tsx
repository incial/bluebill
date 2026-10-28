import type { ReactNode } from 'react';
import { cx } from './cx';

export function Card({ title, actions, flush, className, id, children }: { title?: string; actions?: ReactNode; flush?: boolean; className?: string; id?: string; children: ReactNode }) {
  return (
    <section id={id} className={cx('card', flush && 'card-flush', className)}>
      {title || actions ? (
        <div className="row-between" style={{ marginBottom: 14, padding: flush ? '20px 24px 0' : 0 }}>
          {title ? <h2 style={{ margin: 0 }}>{title}</h2> : <span />}
          {actions}
        </div>
      ) : null}
      {children}
    </section>
  );
}

import type { ReactNode } from 'react';

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <header className="row-between" style={{ margin: '8px 0 22px' }}>
      <div>
        <h1 style={{ fontSize: 'clamp(26px, 4vw, 38px)' }}>{title}</h1>
        {subtitle ? <p className="muted" style={{ margin: '6px 0 0', fontSize: 14 }}>{subtitle}</p> : null}
      </div>
      {actions ? <div className="row">{actions}</div> : null}
    </header>
  );
}

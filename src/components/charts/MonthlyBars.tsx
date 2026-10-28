import { formatINR } from '@/lib/money';
import { monthLabel } from '@/lib/dates';
import { cx } from '../ui/cx';

/** Six-month bar chart drawn on the server from numbers the database already summed. No client JavaScript. */
export function MonthlyBars({ months }: { months: { month: string; amount: number }[] }) {
  const max = Math.max(1, ...months.map((m) => m.amount));
  return (
    <div className="bars" role="img" aria-label="Collected income by month">
      {months.map((m, i) => (
        <div key={m.month} className="bar-col">
          <div className="bar-value">{m.amount ? formatINR(m.amount) : '—'}</div>
          <div className={cx('bar', i === months.length - 1 && 'bar-current')} style={{ height: `${Math.max(4, Math.round((m.amount / max) * 100))}%` }} />
          <div className="bar-label">{monthLabel(m.month).slice(0, 3)}</div>
        </div>
      ))}
    </div>
  );
}

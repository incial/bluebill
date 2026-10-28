import type { DisplayStatus } from '@/types/domain';
import { cx } from './cx';

const LABELS: Record<DisplayStatus, string> = { draft: 'Draft', pending: 'Pending', overdue: 'Overdue', paid: 'Paid' };

export function StatusBadge({ status }: { status: DisplayStatus }) {
  return <span className={cx('badge', `badge-${status}`)}>{LABELS[status]}</span>;
}

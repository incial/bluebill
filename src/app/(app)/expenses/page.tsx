import type { Metadata } from 'next';
import { requireUser } from '@/server/auth/current-user';
import { getDb } from '@/server/db/client';
import { listExpenses } from '@/server/services/expenses';
import { expenseListQuery } from '@/server/validation/schemas';
import { parseSearchParams, type RawSearchParams } from '@/server/validation/search';
import { DeleteButton } from '@/components/customers/DeleteButton';
import { ExpenseForm } from '@/components/expenses/ExpenseForm';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { LinkButton } from '@/components/ui/Button';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { StatCard } from '@/components/ui/StatCard';
import { monthLabel, prettyDate, shiftMonth, todayIST } from '@/lib/dates';
import { formatINRFixed } from '@/lib/money';

export const metadata: Metadata = { title: 'Expenses' };

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const user = await requireUser();
  const today = todayIST();
  const query = parseSearchParams(expenseListQuery, await searchParams);
  const month = query.month ?? today.slice(0, 7);
  const data = await listExpenses(await getDb(), user.id, { month, page: query.page, pageSize: query.pageSize });

  return (
    <>
      <PageHeader
        title="Expenses"
        subtitle={monthLabel(month)}
        actions={<><LinkButton small href={`/expenses?month=${shiftMonth(month, -1)}`}>← {monthLabel(shiftMonth(month, -1))}</LinkButton><LinkButton small href={`/expenses?month=${shiftMonth(month, 1)}`}>{monthLabel(shiftMonth(month, 1))} →</LinkButton></>}
      />
      <div className="stack">
        <div className="grid-auto">
          <StatCard label="Spent (before GST)" value={formatINRFixed(data.totalAmount)} note={`${data.total} expense${data.total === 1 ? '' : 's'}`} />
          <StatCard label="Input tax credit" value={formatINRFixed(data.totalGst)} note="GST paid on these expenses" accent />
        </div>
        <Card flush>
          {data.items.length === 0 ? (
            <EmptyState title="No expenses this month." />
          ) : (
            <div className="table-scroll">
              <table className="table">
                <thead><tr><th>Date</th><th>Category</th><th>Description</th><th className="right">Amount</th><th className="right">GST</th><th /></tr></thead>
                <tbody>
                  {data.items.map((e) => (
                    <tr key={e.id}>
                      <td className="muted">{prettyDate(e.date)}</td>
                      <td>{e.category}</td>
                      <td>{e.name || '—'}</td>
                      <td className="right num">{formatINRFixed(e.amount)}</td>
                      <td className="right num">{formatINRFixed(e.gst)}</td>
                      <td className="right"><DeleteButton endpoint={`/api/expenses/${e.id}`} what="this expense" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pagination basePath="/expenses" params={{ month }} page={query.page} pageSize={query.pageSize} total={data.total} />
        </Card>
        <Card title="Add an expense"><ExpenseForm today={today} /></Card>
      </div>
    </>
  );
}

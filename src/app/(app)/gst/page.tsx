import type { Metadata } from 'next';
import { requireUser } from '@/server/auth/current-user';
import { getDb } from '@/server/db/client';
import { getGst } from '@/server/services/analytics';
import { gstQuery } from '@/server/validation/schemas';
import { parseSearchParams, type RawSearchParams } from '@/server/validation/search';
import { FilingToggle } from '@/components/gst/FilingToggle';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { LinkButton } from '@/components/ui/Button';
import { PageHeader } from '@/components/ui/PageHeader';
import { StatCard } from '@/components/ui/StatCard';
import { Tabs } from '@/components/ui/Tabs';
import { monthLabel, prettyDate, shiftMonth } from '@/lib/dates';
import { basisPointsToPercent, formatINR, formatINRFixed } from '@/lib/money';

export const metadata: Metadata = { title: 'GST & accounts' };

export default async function GstPage({ searchParams }: { searchParams: Promise<RawSearchParams & { tab?: string }> }) {
  const user = await requireUser();
  const raw = await searchParams;
  const { month: requested } = parseSearchParams(gstQuery, raw);
  const data = await getGst(await getDb(), user.id, requested);
  const tab = raw.tab === 'pl' ? 'pl' : 'filing';
  const base = (m: string, t: string) => `/gst?month=${m}&tab=${t}`;
  const maxCategory = Math.max(1, ...data.categories.map((c) => c.amount));

  return (
    <>
      <PageHeader
        title="GST & accounts"
        subtitle={monthLabel(data.month)}
        actions={<><LinkButton small href={base(shiftMonth(data.month, -1), tab)}>← {monthLabel(shiftMonth(data.month, -1))}</LinkButton><LinkButton small href={base(shiftMonth(data.month, 1), tab)}>{monthLabel(shiftMonth(data.month, 1))} →</LinkButton></>}
      />
      <div className="stack">
        <Tabs items={[{ label: 'Filing', href: base(data.month, 'filing'), active: tab === 'filing' }, { label: 'Profit & loss', href: base(data.month, 'pl'), active: tab === 'pl' }]} />

        {tab === 'filing' ? (
          <>
            <div className="grid-auto">
              <StatCard label="Taxable value" value={formatINR(data.taxable)} note={`${data.invoiceCount} invoice${data.invoiceCount === 1 ? '' : 's'}`} />
              <StatCard label="Output GST" value={formatINRFixed(data.outputTax)} note={`CGST ${formatINRFixed(data.cgst)} · SGST ${formatINRFixed(data.sgst)}`} />
              <StatCard label="Input tax credit" value={formatINRFixed(data.inputTaxCredit)} note="From expenses" />
              <StatCard label="GST payable" value={formatINRFixed(data.payable)} accent />
            </div>

            <Card title="Rate-wise summary (GSTR-1 workings)" flush actions={<LinkButton small href={`/api/reports/gstr1?month=${data.month}`} download>↓ GSTR-1 CSV</LinkButton>}>
              {data.slabs.length === 0 ? (
                <EmptyState title="No invoices issued this month." />
              ) : (
                <div className="table-scroll">
                  <table className="table">
                    <thead><tr><th>Rate</th><th className="right">Invoices</th><th className="right">Taxable</th><th className="right">CGST</th><th className="right">SGST</th><th className="right">Tax</th></tr></thead>
                    <tbody>
                      {data.slabs.map((s) => (
                        <tr key={s.taxBp}>
                          <td style={{ fontWeight: 700 }}>{basisPointsToPercent(s.taxBp)}%</td>
                          <td className="right num">{s.invoiceCount}</td>
                          <td className="right num">{formatINRFixed(s.taxable)}</td>
                          <td className="right num">{formatINRFixed(s.cgst)}</td>
                          <td className="right num">{formatINRFixed(s.sgst)}</td>
                          <td className="right num">{formatINRFixed(s.tax)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <Card title="Return filing tracker">
              <div className="stack">
                {data.returns.map((r) => (
                  <div key={r.type} className="row-between">
                    <div>
                      <div style={{ fontWeight: 700 }}>{r.type}</div>
                      <div className="muted" style={{ fontSize: 12.5 }}>Due {prettyDate(r.dueDate)}</div>
                    </div>
                    <div className="row">
                      <span className={`badge ${r.filed ? 'badge-paid' : r.overdue ? 'badge-overdue' : 'badge-draft'}`}>{r.filed ? 'Filed' : r.overdue ? 'Overdue' : 'Not filed'}</span>
                      <FilingToggle period={data.month} type={r.type} filed={r.filed} />
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </>
        ) : (
          <>
            <div className="grid-auto">
              <StatCard label="Revenue (before GST)" value={formatINRFixed(data.revenue)} />
              <StatCard label="Expenses" value={formatINRFixed(data.expenses)} />
              <StatCard label={`Net profit · ${data.marginPercent}%`} value={formatINRFixed(data.profit)} accent={data.profit >= 0} />
            </div>
            <div className="grid-2">
              <Card title="Spending by category">
                {data.categories.length === 0 ? <EmptyState title="No expenses this month." /> : (
                  <div className="stack">
                    {data.categories.map((c) => (
                      <div key={c.category}>
                        <div className="row-between" style={{ fontSize: 13.5 }}><span>{c.category}</span><span className="num">{formatINRFixed(c.amount)}</span></div>
                        <div style={{ height: 8, borderRadius: 999, background: 'var(--inset)', marginTop: 5 }}><div style={{ width: `${Math.round((c.amount / maxCategory) * 100)}%`, height: 8, borderRadius: 999, background: 'var(--accent)' }} /></div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
              <Card title="Top items by value">
                {data.topItems.length === 0 ? <EmptyState title="No invoices this month." /> : (
                  <div className="stack">
                    {data.topItems.map((i) => (
                      <div key={i.name} className="row-between">
                        <div><div style={{ fontWeight: 600 }}>{i.name}</div><div className="faint" style={{ fontSize: 12 }}>{i.qty} units · {i.sharePercent}% of revenue</div></div>
                        <div className="num">{formatINRFixed(i.value)}</div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          </>
        )}
      </div>
    </>
  );
}

import type { Metadata } from 'next';
import Link from 'next/link';
import { requireUser } from '@/server/auth/current-user';
import { getDb } from '@/server/db/client';
import { getReport } from '@/server/services/reports';
import { reportQuery } from '@/server/validation/schemas';
import { parseSearchParams, type RawSearchParams } from '@/server/validation/search';
import { PrintButton } from '@/components/invoices/PrintButton';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { LinkButton } from '@/components/ui/Button';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { StatCard } from '@/components/ui/StatCard';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Tabs } from '@/components/ui/Tabs';
import { formatINRFixed } from '@/lib/money';
import { prettyDate } from '@/lib/dates';
import { AppError } from '@/server/http/errors';

export const metadata: Metadata = { title: 'Reports' };

const PRESETS = [['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly'], ['custom', 'Custom'], ['all', 'All time']] as const;

export default async function ReportsPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const user = await requireUser();
  const query = parseSearchParams(reportQuery, await searchParams);
  let report;
  let rangeError: string | null = null;
  try {
    report = await getReport(await getDb(), user.id, query);
  } catch (error) {
    if (!(error instanceof AppError) || error.status !== 400) throw error;
    rangeError = error.message;
    report = await getReport(await getDb(), user.id, { ...query, preset: 'monthly', from: undefined, to: undefined });
  }
  const csvParams = new URLSearchParams({ preset: report.preset });
  if (report.preset === 'custom') { csvParams.set('from', report.from); csvParams.set('to', report.to); }

  return (
    <>
      <PageHeader
        title="Reports"
        subtitle={`${prettyDate(report.from)} — ${prettyDate(report.to)}`}
        actions={<><LinkButton small href={`/api/reports/export?${csvParams.toString()}`} download>↓ Download CSV</LinkButton><PrintButton /></>}
      />
      <div className="stack">
        <div className="row-between no-print">
          <Tabs items={PRESETS.map(([value, label]) => ({ label, href: `/reports?preset=${value}`, active: report.preset === value }))} />
          <form className="row" method="get" action="/reports">
            <input type="hidden" name="preset" value="custom" />
            <input className="input" type="date" name="from" defaultValue={report.from} aria-label="From" style={{ width: 150 }} />
            <input className="input" type="date" name="to" defaultValue={report.to} aria-label="To" style={{ width: 150 }} />
            <button className="btn btn-sm" type="submit">Apply</button>
          </form>
        </div>
        {rangeError ? <div className="alert alert-error" role="alert">{rangeError} Showing this month instead.</div> : null}

        <div className="grid-auto">
          <StatCard label="Invoiced" value={formatINRFixed(report.invoiced)} note={`${report.invoicedCount} invoice${report.invoicedCount === 1 ? '' : 's'} issued`} />
          <StatCard label="Collected" value={formatINRFixed(report.collected)} note="Payments received in this period" accent />
          <StatCard label="Outstanding" value={formatINRFixed(report.outstanding)} note="Issued in this period, unpaid" />
          <StatCard label="GST charged" value={formatINRFixed(report.gst)} />
        </div>

        <Card flush id="reportsheet">
          {report.rows.items.length === 0 ? (
            <EmptyState title="No invoices were issued in this period." />
          ) : (
            <div className="table-scroll">
              <table className="table">
                <thead><tr><th>Invoice</th><th>Customer</th><th>Issued</th><th>Status</th><th className="right">Tax</th><th className="right">Total</th></tr></thead>
                <tbody>
                  {report.rows.items.map((r) => (
                    <tr key={r.number}>
                      <td style={{ fontWeight: 700 }}>{r.number}</td>
                      <td>{r.customerName}</td>
                      <td className="muted">{prettyDate(r.issueDate)}</td>
                      <td><StatusBadge status={r.status} /></td>
                      <td className="right num">{formatINRFixed(r.taxAmount)}</td>
                      <td className="right num">{formatINRFixed(r.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pagination basePath="/reports" params={{ preset: report.preset, from: report.preset === 'custom' ? report.from : undefined, to: report.preset === 'custom' ? report.to : undefined }} page={report.rows.page} pageSize={report.rows.pageSize} total={report.rows.total} />
        </Card>
        <p className="faint no-print" style={{ fontSize: 12 }}>Invoiced and outstanding count invoices issued in the period (drafts excluded). Collected counts payments received in the period, whenever the invoice was issued. <Link href="/gst">GST workings</Link></p>
      </div>
    </>
  );
}

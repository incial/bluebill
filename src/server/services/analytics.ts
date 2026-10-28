import type { Db } from '../db/types';
import * as analytics from '../repositories/analytics';
import { listFilings } from '../repositories/business';
import { listInvoices } from '../repositories/invoices';
import { endOfMonth, shiftMonth, startOfMonth, todayIST } from '@/lib/dates';
import type { DashboardData, GstData, GstReturnStatus } from '@/types/domain';

/** Everything the dashboard shows, from four independent queries run together (no per-row follow-ups). */
export async function getDashboard(db: Db, userId: number, today = todayIST()): Promise<DashboardData> {
  const month = today.slice(0, 7);
  const [summary, months, recent, upcoming] = await Promise.all([
    analytics.dashboardSummary(db, userId, today, `${month}-01`, endOfMonth(month)),
    analytics.monthlyIncome(db, userId, today),
    listInvoices(db, userId, today, { page: 1, pageSize: 5 }),
    analytics.upcomingRecurring(db, userId, today, 30),
  ]);
  return {
    today,
    ...summary,
    sixMonthIncome: months.reduce((sum, m) => sum + m.amount, 0),
    months,
    recent: recent.rows,
    upcomingRecurring: upcoming,
  };
}

/** GSTR-1 is due on the 11th and GSTR-3B on the 20th of the month after the period. */
function returnDueDates(month: string): { type: 'GSTR-1' | 'GSTR-3B'; dueDate: string }[] {
  const next = shiftMonth(month, 1);
  return [
    { type: 'GSTR-1', dueDate: `${next}-11` },
    { type: 'GSTR-3B', dueDate: `${next}-20` },
  ];
}

export async function getGst(db: Db, userId: number, month: string | undefined, today = todayIST()): Promise<GstData> {
  const period = month ?? today.slice(0, 7);
  const from = startOfMonth(`${period}-01`);
  const to = endOfMonth(period);
  const [slabs, totals, categories, items, filings] = await Promise.all([
    analytics.gstSlabs(db, userId, from, to),
    analytics.expenseTotals(db, userId, from, to),
    analytics.expensesByCategory(db, userId, from, to),
    analytics.topItems(db, userId, from, to, 6),
    listFilings(db, userId, [period]),
  ]);

  const taxable = slabs.reduce((s, r) => s + r.taxable, 0);
  const outputTax = slabs.reduce((s, r) => s + r.tax, 0);
  const cgst = slabs.reduce((s, r) => s + r.cgst, 0);
  const sgst = slabs.reduce((s, r) => s + r.sgst, 0);
  const profit = taxable - totals.expenses;
  const filed = new Set(filings.map((f) => f.type));
  const returns: GstReturnStatus[] = returnDueDates(period).map((r) => ({
    type: r.type,
    dueDate: r.dueDate,
    filed: filed.has(r.type),
    overdue: !filed.has(r.type) && today > r.dueDate,
  }));

  return {
    month: period,
    today,
    invoiceCount: slabs.reduce((s, r) => s + r.invoiceCount, 0),
    taxable,
    outputTax,
    cgst,
    sgst,
    inputTaxCredit: totals.inputTaxCredit,
    // Tax payable is never negative; surplus credit is carried forward by the taxpayer, not refunded here.
    payable: Math.max(0, outputTax - totals.inputTaxCredit),
    slabs,
    returns,
    revenue: taxable,
    expenses: totals.expenses,
    profit,
    marginPercent: taxable > 0 ? Math.round((profit / taxable) * 100) : 0,
    categories,
    topItems: items.map((i) => ({ ...i, sharePercent: taxable > 0 ? Math.round((i.value / taxable) * 100) : 0 })),
  };
}


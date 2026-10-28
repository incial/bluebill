import type { Db } from '../db/types';
import { badRequest } from '../http/errors';
import * as repo from '../repositories/reports';
import { addDays, endOfMonth, startOfMonth, todayIST } from '@/lib/dates';
import { csvRow } from '@/lib/csv';
import type { ReportData, ReportPreset, ReportRow } from '@/types/domain';

/** Turns a preset into an inclusive [from, to] date range (all dates are IST calendar days). */
export async function resolveRange(db: Db, userId: number, preset: ReportPreset, from: string | undefined, to: string | undefined, today: string): Promise<{ from: string; to: string }> {
  switch (preset) {
    case 'daily':
      return { from: today, to: today };
    case 'weekly':
      return { from: addDays(today, -6), to: today }; // today and the six days before it: seven days
    case 'monthly':
      return { from: startOfMonth(today), to: today };
    case 'all':
      return { from: (await repo.earliestIssueDate(db, userId)) ?? today, to: today };
    case 'custom': {
      const start = from ?? startOfMonth(today);
      const end = to ?? today;
      if (start > end) throw badRequest('The start date must be on or before the end date.');
      return { from: start, to: end };
    }
  }
}

export async function getReport(
  db: Db,
  userId: number,
  q: { preset: ReportPreset; from?: string | undefined; to?: string | undefined; page: number; pageSize: number },
  today = todayIST(),
): Promise<ReportData> {
  const range = await resolveRange(db, userId, q.preset, q.from, q.to, today);
  const [summary, rows] = await Promise.all([
    repo.reportSummary(db, userId, range.from, range.to),
    repo.reportRows(db, userId, range.from, range.to, today, { page: q.page, pageSize: q.pageSize }),
  ]);
  return {
    preset: q.preset,
    ...range,
    generatedOn: today,
    ...summary,
    rows: { items: rows.rows, total: rows.total, page: q.page, pageSize: q.pageSize },
  };
}

const CSV_HEAD = ['Invoice', 'Customer', 'Issued', 'Due', 'Status', 'Paid on', 'Subtotal (INR)', 'Tax (INR)', 'Total (INR)'];
const inr = (paise: number) => (paise / 100).toFixed(2);

export async function exportReportCsv(db: Db, userId: number, q: { preset: ReportPreset; from?: string | undefined; to?: string | undefined }, today = todayIST()): Promise<{ filename: string; csv: string }> {
  const range = await resolveRange(db, userId, q.preset, q.from, q.to, today);
  const [summary, { rows }] = await Promise.all([
    repo.reportSummary(db, userId, range.from, range.to),
    repo.reportRows(db, userId, range.from, range.to, today, null),
  ]);
  const lines = [
    csvRow(['Financial report']),
    csvRow([`${range.from} to ${range.to}`]),
    '',
    csvRow(CSV_HEAD),
    ...rows.map((r: ReportRow) => csvRow([r.number, r.customerName, r.issueDate, r.dueDate, r.status, r.paidOn ?? '', inr(r.subtotal), inr(r.taxAmount), inr(r.total)])),
    '',
    csvRow(['Invoiced', inr(summary.invoiced)]),
    csvRow(['Collected', inr(summary.collected)]),
    csvRow(['Outstanding', inr(summary.outstanding)]),
    csvRow(['GST charged', inr(summary.gst)]),
    csvRow(['Invoice count', summary.invoicedCount]),
  ];
  return { filename: `report-${range.from}-to-${range.to}.csv`, csv: `﻿${lines.join('\n')}\n` };
}

/** GSTR-1 style workings for one month: one row per non-draft invoice with its tax split. */
export async function exportGstr1Csv(db: Db, userId: number, month: string, today = todayIST()): Promise<{ filename: string; csv: string }> {
  const from = `${month}-01`;
  const { rows } = await repo.reportRows(db, userId, from, endOfMonth(month), today, null);
  const head = ['Invoice', 'Customer', 'Issued', 'Taxable value (INR)', 'CGST (INR)', 'SGST (INR)', 'Invoice total (INR)'];
  const lines = [
    csvRow(head),
    ...rows.map((r) => {
      const cgst = Math.floor(r.taxAmount / 2);
      return csvRow([r.number, r.customerName, r.issueDate, inr(r.subtotal), inr(cgst), inr(r.taxAmount - cgst), inr(r.total)]);
    }),
  ];
  return { filename: `gstr1-${month}.csv`, csv: `﻿${lines.join('\n')}\n` };
}

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '@/server/db/types';
import { getDashboard, getGst } from '@/server/services/analytics';
import { exportGstr1Csv, exportReportCsv, getReport } from '@/server/services/reports';
import { accountLeaderboard, customerLeaderboard } from '@/server/services/leaderboards';
import { setFiling } from '@/server/services/business';
import { createExpense } from '@/server/services/expenses';
import { changeStatus } from '@/server/services/invoices';
import { AppError } from '@/server/http/errors';
import { create, makeUser, newDb, TODAY } from '../helpers';

let db: Db;
let u: number;

const cust = (name: string) => ({ name, contact: '', email: '', phone: '', address: '', gstin: '' });
const item = (name: string, qty: number, rate: number) => [{ name, description: '', qty, rate }];

/**
 * One account with a hand-built ledger (today = 2026-10-23). Every expected number in this file was worked
 * out on paper from this table, not copied from the code's output.
 *
 *  inv  customer  issued      due         tax   amount    state
 *  A    Acme      2026-10-02  2026-10-16  18%   10,000    sent, overdue            total 11,800.00
 *  B    Acme      2026-10-10  2026-11-09  18%    5,000    sent, pending            total  5,900.00
 *  C    Blue      2026-09-05  2026-09-19  12%   20,000    paid 2026-09-12 (7 days) total 22,400.00
 *  D    Blue      2026-10-01  2026-10-15   5%    3,001    paid 2026-10-04 (3 days) total  3,151.05
 *  E    Acme      2026-08-01  2026-08-15  18%    8,000    paid 2026-08-20 (19 d)   total  9,440.00
 *  F    Acme      2026-10-20  2026-11-03  18%    1,000    draft
 *  G    one-off   2026-10-05  2026-10-19   0%      700    sent, overdue            total    700.00
 */
beforeAll(async () => {
  db = await newDb();
  u = (await makeUser(db, 'ledger')).id;
  const acme = (await create(db, u, { saveCustomer: true, customer: cust('Acme'), items: item('Seed', 1, 1), issueDate: '2026-01-01', dueDate: '2026-01-02', status: 'draft' })).customerId!;
  const blue = (await create(db, u, { saveCustomer: true, customer: cust('Blue'), items: item('Seed', 1, 1), issueDate: '2026-01-01', dueDate: '2026-01-02', status: 'draft' })).customerId!;
  // remove the two seed drafts so the ledger above is exact
  await db.query("DELETE FROM invoices WHERE user_id = $1 AND status = 'draft'", [u]);
  const mk = (customerId: number | null, name: string, issue: string, due: string, taxBp: number, items: ReturnType<typeof item>, status: 'draft' | 'sent' = 'sent') =>
    create(db, u, { customerId, customer: cust(name), issueDate: issue, dueDate: due, taxBp, items, status });

  await mk(acme, 'Acme', '2026-10-02', '2026-10-16', 1800, item('Branding', 1, 1_000_000)); // A
  await mk(acme, 'Acme', '2026-10-10', '2026-11-09', 1800, item('Retainer', 1, 500_000)); // B
  const c = await mk(blue, 'Blue', '2026-09-05', '2026-09-19', 1200, item('Website', 1, 2_000_000)); // C
  const d = await mk(blue, 'Blue', '2026-10-01', '2026-10-15', 500, item('Prints', 2, 150_050)); // D
  const e = await mk(acme, 'Acme', '2026-08-01', '2026-08-15', 1800, item('Posters', 1, 800_000)); // E
  await mk(acme, 'Acme', '2026-10-20', '2026-11-03', 1800, item('Draft work', 1, 100_000), 'draft'); // F
  await mk(null, 'Walk-in', '2026-10-05', '2026-10-19', 0, item('Misc', 1, 70_000)); // G
  await changeStatus(db, u, c.id, 'paid', '2026-09-12', TODAY);
  await changeStatus(db, u, d.id, 'paid', '2026-10-04', TODAY);
  await changeStatus(db, u, e.id, 'paid', '2026-08-20', TODAY);

  const ex = (date: string, category: 'Software' | 'Rent' | 'Travel', amount: number, gst: number) => createExpense(db, u, { date, category, name: '', amount, gst });
  await ex('2026-10-03', 'Software', 740_000, 133_200);
  await ex('2026-10-05', 'Rent', 2_200_000, 0);
  await ex('2026-09-09', 'Travel', 300_000, 15_000);
});
afterAll(() => db.close());

describe('dashboard', () => {
  it('computes every headline from the ledger', async () => {
    const d = await getDashboard(db, u, TODAY);
    expect(d.overdueAmount).toBe(1_180_000 + 70_000); // A and G
    expect(d.overdueCount).toBe(2);
    expect(d.outstandingAmount).toBe(1_180_000 + 590_000 + 70_000); // everything still sent
    expect(d.pendingCount).toBe(1); // B
    expect(d.paidCount).toBe(3);
    expect(d.draftCount).toBe(1);
    expect(d.collectedThisMonth).toBe(315_105); // only D was paid in October
    expect(d.avgDaysToPay).toBe(10); // (7 + 3 + 19) / 3 = 9.67
  });

  it('returns six months ending this month, with empty months present as zero', async () => {
    const d = await getDashboard(db, u, TODAY);
    expect(d.months.map((m) => m.month)).toEqual(['2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10']);
    expect(d.months.map((m) => m.amount)).toEqual([0, 0, 0, 944_000, 2_240_000, 315_105]);
    expect(d.sixMonthIncome).toBe(3_499_105);
  });

  it('crosses a year boundary correctly', async () => {
    const d = await getDashboard(db, u, '2027-02-10');
    expect(d.months.map((m) => m.month)).toEqual(['2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02']);
  });

  it('lists the five newest invoices and the upcoming recurring ones', async () => {
    const d = await getDashboard(db, u, TODAY);
    expect(d.recent.map((r) => r.issueDate)).toEqual(['2026-10-20', '2026-10-10', '2026-10-05', '2026-10-02', '2026-10-01']);
    expect(d.recent.find((r) => r.issueDate === '2026-10-10')?.displayStatus).toBe('pending');
    expect(d.recent.find((r) => r.issueDate === '2026-10-02')?.displayStatus).toBe('overdue');
    expect(d.upcomingRecurring).toEqual([]);
  });

  it('is empty and zero for a brand-new account', async () => {
    const fresh = (await makeUser(db, 'fresh')).id;
    const d = await getDashboard(db, fresh, TODAY);
    expect(d).toMatchObject({ overdueAmount: 0, outstandingAmount: 0, paidCount: 0, collectedThisMonth: 0, avgDaysToPay: null, sixMonthIncome: 0, recent: [] });
    expect(d.months).toHaveLength(6);
  });
});

describe('GST and profit & loss', () => {
  it('groups output tax by slab, excluding drafts and other months', async () => {
    const g = await getGst(db, u, '2026-10', TODAY);
    expect(g.slabs).toEqual([
      { taxBp: 0, invoiceCount: 1, taxable: 70_000, cgst: 0, sgst: 0, tax: 0 },
      { taxBp: 500, invoiceCount: 1, taxable: 300_100, cgst: 7_502, sgst: 7_503, tax: 15_005 }, // odd paisa goes to SGST
      { taxBp: 1800, invoiceCount: 2, taxable: 1_500_000, cgst: 135_000, sgst: 135_000, tax: 270_000 },
    ]);
    expect(g.invoiceCount).toBe(4);
    expect(g.taxable).toBe(1_870_100);
    expect(g.outputTax).toBe(285_005);
    expect(g.cgst + g.sgst).toBe(g.outputTax);
  });

  it('nets input tax credit and never reports a negative payable', async () => {
    const g = await getGst(db, u, '2026-10', TODAY);
    expect(g.inputTaxCredit).toBe(133_200);
    expect(g.payable).toBe(285_005 - 133_200);
    const sep = await getGst(db, u, '2026-09', TODAY); // output 240,000 vs credit 15,000
    expect(sep.payable).toBe(240_000 - 15_000);
    const aug = await getGst(db, u, '2026-08', TODAY);
    expect(aug.outputTax).toBe(144_000);
    const none = await getGst(db, u, '2026-06', TODAY);
    expect(none.payable).toBe(0);
    expect(none.slabs).toEqual([]);
  });

  it('profit and loss: revenue is taxable value, expenses exclude GST, margin handles losses', async () => {
    const g = await getGst(db, u, '2026-10', TODAY);
    expect(g.revenue).toBe(1_870_100);
    expect(g.expenses).toBe(2_940_000);
    expect(g.profit).toBe(1_870_100 - 2_940_000);
    expect(g.marginPercent).toBe(-57);
    expect(g.categories).toEqual([{ category: 'Rent', amount: 2_200_000 }, { category: 'Software', amount: 740_000 }]);
    expect(g.topItems.map((i) => [i.name, i.value, i.sharePercent])).toEqual([['Branding', 1_000_000, 53], ['Retainer', 500_000, 27], ['Prints', 300_100, 16], ['Misc', 70_000, 4]]);
    expect(g.topItems.find((i) => i.name === 'Prints')?.qty).toBe(2);
  });

  it('has zero margin (not NaN) when there is no revenue', async () => {
    const g = await getGst(db, u, '2026-06', TODAY);
    expect(g.marginPercent).toBe(0);
    expect(g.topItems).toEqual([]);
  });

  it('tracks return filing: due on the 11th and 20th of the following month', async () => {
    const before = await getGst(db, u, '2026-08', TODAY);
    expect(before.returns).toEqual([
      { type: 'GSTR-1', dueDate: '2026-09-11', filed: false, overdue: true },
      { type: 'GSTR-3B', dueDate: '2026-09-20', filed: false, overdue: true },
    ]);
    await setFiling(db, u, { period: '2026-08', type: 'GSTR-1', filed: true });
    const after = await getGst(db, u, '2026-08', TODAY);
    expect(after.returns[0]).toMatchObject({ type: 'GSTR-1', filed: true, overdue: false });
    await setFiling(db, u, { period: '2026-08', type: 'GSTR-1', filed: false });
    expect((await getGst(db, u, '2026-08', TODAY)).returns[0]?.filed).toBe(false);
    const current = await getGst(db, u, '2026-10', TODAY);
    expect(current.returns.every((r) => !r.overdue)).toBe(true);
    const dec = await getGst(db, u, '2026-12', TODAY);
    expect(dec.returns.map((r) => r.dueDate)).toEqual(['2027-01-11', '2027-01-20']); // year rollover
  });
});

describe('reports', () => {
  const page = { page: 1, pageSize: 50 };

  it('monthly: issued-in-period figures and cash collected in the period', async () => {
    const r = await getReport(db, u, { preset: 'monthly', ...page }, TODAY);
    expect([r.from, r.to]).toEqual(['2026-10-01', TODAY]);
    expect(r.invoicedCount).toBe(4);
    expect(r.invoiced).toBe(1_180_000 + 590_000 + 315_105 + 70_000);
    expect(r.collected).toBe(315_105);
    expect(r.outstanding).toBe(1_840_000);
    expect(r.gst).toBe(285_005);
    expect(r.rows.total).toBe(4);
  });

  it('collected counts payments received in the period even if the invoice was issued earlier', async () => {
    const r = await getReport(db, u, { preset: 'custom', from: '2026-09-01', to: '2026-09-30', ...page }, TODAY);
    expect(r.collected).toBe(2_240_000); // C, paid 12 Sep
    expect(r.invoiced).toBe(2_240_000);
    const oct = await getReport(db, u, { preset: 'custom', from: '2026-10-01', to: '2026-10-31', ...page }, TODAY);
    expect(oct.collected).toBe(315_105);
  });

  it('range ends are inclusive: a one-day range finds that day, the day after does not', async () => {
    const day = await getReport(db, u, { preset: 'custom', from: '2026-09-05', to: '2026-09-05', ...page }, TODAY);
    expect(day.invoicedCount).toBe(1);
    const next = await getReport(db, u, { preset: 'custom', from: '2026-09-06', to: '2026-09-06', ...page }, TODAY);
    expect(next.invoicedCount).toBe(0);
  });

  it('weekly is seven calendar days including today; daily is today only', async () => {
    const w = await getReport(db, u, { preset: 'weekly', ...page }, TODAY);
    expect([w.from, w.to]).toEqual(['2026-10-17', '2026-10-23']);
    const edge = await getReport(db, u, { preset: 'weekly', ...page }, '2026-10-10'); // window 4 Oct - 10 Oct includes B (10 Oct) and G (5 Oct)
    expect(edge.invoicedCount).toBe(2);
    expect((await getReport(db, u, { preset: 'daily', ...page }, '2026-10-10')).invoicedCount).toBe(1);
  });

  it('all-time starts at the first invoice and drafts never count', async () => {
    const r = await getReport(db, u, { preset: 'all', ...page }, TODAY);
    expect(r.from).toBe('2026-08-01');
    expect(r.invoicedCount).toBe(6);
    expect(r.invoiced).toBe(5_339_105);
    expect(r.collected).toBe(3_499_105);
  });

  it('pages report rows without losing or repeating any', async () => {
    const all = await getReport(db, u, { preset: 'all', page: 1, pageSize: 50 }, TODAY);
    const p1 = await getReport(db, u, { preset: 'all', page: 1, pageSize: 4 }, TODAY);
    const p2 = await getReport(db, u, { preset: 'all', page: 2, pageSize: 4 }, TODAY);
    expect(p1.rows.items).toHaveLength(4);
    expect(p2.rows.items).toHaveLength(2);
    expect([...p1.rows.items, ...p2.rows.items].map((x) => x.number)).toEqual(all.rows.items.map((x) => x.number));
  });

  it('rejects an inverted custom range', async () => {
    await expect(getReport(db, u, { preset: 'custom', from: '2026-10-10', to: '2026-10-01', ...page }, TODAY)).rejects.toSatisfy((e: unknown) => e instanceof AppError && e.status === 400);
  });

  it('exports CSV that matches the screen and cannot carry spreadsheet formulas', async () => {
    const evil = (await makeUser(db, 'csv')).id;
    await create(db, evil, { customer: cust('=HYPERLINK("http://x","click")'), issueDate: '2026-10-05', dueDate: '2026-10-20' });
    const { csv, filename } = await exportReportCsv(db, evil, { preset: 'monthly' }, TODAY);
    expect(filename).toBe('report-2026-10-01-to-2026-10-23.csv');
    expect(csv).toContain(`"'=HYPERLINK(""http://x"",""click"")"`);
    expect(csv).not.toMatch(/(^|,)"=HYPERLINK/m);
    const mine = await exportReportCsv(db, u, { preset: 'monthly' }, TODAY);
    expect(mine.csv).toContain('"Invoiced","21551.05"');
    expect(mine.csv).toContain('"Collected","3151.05"');
  });

  it('exports GSTR-1 workings per invoice with the paisa-exact CGST/SGST split', async () => {
    const { csv } = await exportGstr1Csv(db, u, '2026-10', TODAY);
    const row = csv.split('\n').find((l) => l.includes('Blue'));
    expect(row).toContain('"3001.00","75.02","75.03","3151.05"'.replace('75.02', '75.02'));
    expect(csv.split('\n').filter((l) => l.startsWith('"INV-')).length).toBe(4);
  });
});

describe('customer leaderboard', () => {
  const range = { from: '2026-01-01', to: TODAY, limit: 10 };

  it('ranks by money actually collected', async () => {
    const board = await customerLeaderboard(db, u, { metric: 'collected', ...range }, TODAY);
    expect(board.map((l) => [l.rank, l.name, l.collected])).toEqual([[1, 'Blue', 2_555_105], [2, 'Acme', 944_000]]);
  });

  it('ranks by billed amount (drafts excluded)', async () => {
    const board = await customerLeaderboard(db, u, { metric: 'billed', ...range }, TODAY);
    expect(board.map((l) => [l.rank, l.name, l.billed, l.invoiceCount])).toEqual([[1, 'Acme', 2_714_000, 3], [2, 'Blue', 2_555_105, 2]]);
  });

  it('"fastest payers" needs at least two paid invoices and averages the days', async () => {
    const board = await customerLeaderboard(db, u, { metric: 'fastest', ...range }, TODAY);
    expect(board.map((l) => [l.name, l.avgDaysToPay, l.rank])).toEqual([['Blue', 5, 1]]); // Acme has only one paid invoice
  });

  it('respects the date window and the limit', async () => {
    const sep = await customerLeaderboard(db, u, { metric: 'collected', from: '2026-09-01', to: '2026-09-30', limit: 10 }, TODAY);
    expect(sep.map((l) => l.name)).toEqual(['Blue']);
    const top1 = await customerLeaderboard(db, u, { metric: 'collected', ...range, limit: 1 }, TODAY);
    expect(top1).toHaveLength(1);
  });

  it('gives tied customers the same rank and a stable order', async () => {
    const t = (await makeUser(db, 'ties')).id;
    for (const name of ['Zed', 'Amy', 'Bob']) {
      const inv = await create(db, t, { saveCustomer: true, customer: cust(name), items: item('X', 1, 100_000) });
      await changeStatus(db, t, inv.id, 'paid', '2026-10-05', TODAY);
    }
    const board = await customerLeaderboard(db, t, { metric: 'collected', ...range }, TODAY);
    expect(board.map((l) => l.rank)).toEqual([1, 1, 1]);
    expect(board.map((l) => l.customerId)).toEqual([...board.map((l) => l.customerId)].sort((a, b) => a - b));
  });

  it("only ever includes the caller's own customers", async () => {
    const other = (await makeUser(db, 'nosy')).id;
    expect(await customerLeaderboard(db, other, { metric: 'collected', ...range }, TODAY)).toEqual([]);
  });
});

describe('account leaderboard (admin)', () => {
  it('ranks accounts across the product by collected money in the window', async () => {
    const board = await accountLeaderboard(db, { metric: 'collected', from: '2026-01-01', to: TODAY, limit: 5 }, TODAY);
    expect(board[0]).toMatchObject({ rank: 1, name: 'ledger', collected: 3_499_105 });
    expect(board.every((l, i) => i === 0 || l.collected <= board[i - 1]!.collected)).toBe(true);
    expect(board.some((l) => l.collected === 0)).toBe(false);
  });
});

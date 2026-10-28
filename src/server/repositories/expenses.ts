import type { Queryable } from '../db/types';
import { queryMaybe, queryOne } from '../db/types';
import type { Expense } from '@/types/domain';
import type { ExpenseBody } from '../validation/schemas';
import { pageOffset } from './sql';

const COLUMNS = `e.id, e.expense_date AS date, e.category, e.name, e.amount, e.gst`;

export const insertExpense = (q: Queryable, userId: number, e: ExpenseBody) =>
  queryOne<Expense>(
    q,
    `INSERT INTO expenses (user_id, expense_date, category, name, amount, gst) VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id, expense_date AS date, category, name, amount, gst`,
    [userId, e.date, e.category, e.name, e.amount, e.gst],
  );

export const updateExpense = (q: Queryable, userId: number, id: number, e: ExpenseBody) =>
  queryMaybe<Expense>(
    q,
    `UPDATE expenses SET expense_date = $3, category = $4, name = $5, amount = $6, gst = $7
     WHERE user_id = $1 AND id = $2 RETURNING id, expense_date AS date, category, name, amount, gst`,
    [userId, id, e.date, e.category, e.name, e.amount, e.gst],
  );

export async function deleteExpense(q: Queryable, userId: number, id: number): Promise<boolean> {
  return (await q.query('DELETE FROM expenses WHERE user_id = $1 AND id = $2 RETURNING id', [userId, id])).length > 0;
}

export async function listExpenses(
  q: Queryable,
  userId: number,
  opts: { from?: string | undefined; to?: string | undefined; page: number; pageSize: number },
): Promise<{ rows: Expense[]; total: number; totalAmount: number; totalGst: number }> {
  const rows = await q.query<Expense & { totalCount: number; totalAmount: number; totalGst: number }>(
    `SELECT ${COLUMNS},
            COUNT(*) OVER () AS "totalCount", SUM(e.amount) OVER () AS "totalAmount", SUM(e.gst) OVER () AS "totalGst"
     FROM expenses e
     WHERE e.user_id = $1 AND ($2::date IS NULL OR e.expense_date >= $2::date) AND ($3::date IS NULL OR e.expense_date <= $3::date)
     ORDER BY e.expense_date DESC, e.id DESC
     LIMIT $4 OFFSET $5`,
    [userId, opts.from ?? null, opts.to ?? null, opts.pageSize, pageOffset(opts.page, opts.pageSize)],
  );
  const first = rows[0];
  return {
    rows: rows.map(({ totalCount: _c, totalAmount: _a, totalGst: _g, ...row }) => row),
    total: first?.totalCount ?? 0,
    totalAmount: first?.totalAmount ?? 0,
    totalGst: first?.totalGst ?? 0,
  };
}

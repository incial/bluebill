import type { Db } from '../db/types';
import { notFound } from '../http/errors';
import * as repo from '../repositories/expenses';
import { endOfMonth } from '@/lib/dates';
import type { Expense, Paged } from '@/types/domain';
import type { ExpenseBody } from '../validation/schemas';

export async function listExpenses(db: Db, userId: number, q: { month?: string | undefined; page: number; pageSize: number }) {
  const range = q.month ? { from: `${q.month}-01`, to: endOfMonth(q.month) } : {};
  const { rows, total, totalAmount, totalGst } = await repo.listExpenses(db, userId, { ...range, page: q.page, pageSize: q.pageSize });
  const paged: Paged<Expense> = { items: rows, total, page: q.page, pageSize: q.pageSize };
  return { ...paged, totalAmount, totalGst };
}

export const createExpense = (db: Db, userId: number, body: ExpenseBody) => repo.insertExpense(db, userId, body);

export async function updateExpense(db: Db, userId: number, id: number, body: ExpenseBody): Promise<Expense> {
  const expense = await repo.updateExpense(db, userId, id, body);
  if (!expense) throw notFound('Expense not found');
  return expense;
}

export async function deleteExpense(db: Db, userId: number, id: number): Promise<void> {
  if (!(await repo.deleteExpense(db, userId, id))) throw notFound('Expense not found');
}

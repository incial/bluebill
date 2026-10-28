import type { Db } from '../db/types';
import { conflict, notFound } from '../http/errors';
import * as repo from '../repositories/customers';
import type { Customer, CustomerWithTotals, Paged } from '@/types/domain';
import type { CustomerBody } from '../validation/schemas';

export async function listCustomers(db: Db, userId: number, q: { q?: string | undefined; page: number; pageSize: number }): Promise<Paged<CustomerWithTotals>> {
  const { rows, total } = await repo.listCustomers(db, userId, { search: q.q, page: q.page, pageSize: q.pageSize });
  return { items: rows, total, page: q.page, pageSize: q.pageSize };
}

export async function getCustomer(db: Db, userId: number, id: number): Promise<Customer> {
  const customer = await repo.getCustomer(db, userId, id);
  if (!customer) throw notFound('Customer not found');
  return customer;
}

export const createCustomer = (db: Db, userId: number, body: CustomerBody) => repo.insertCustomer(db, userId, body);

export async function updateCustomer(db: Db, userId: number, id: number, body: CustomerBody): Promise<Customer> {
  const customer = await repo.updateCustomer(db, userId, id, body);
  if (!customer) throw notFound('Customer not found');
  return customer;
}

export async function deleteCustomer(db: Db, userId: number, id: number): Promise<void> {
  if (await repo.deleteUnusedCustomer(db, userId, id)) return;
  if (await repo.getCustomer(db, userId, id)) throw conflict('This customer has invoices, so it cannot be deleted.');
  throw notFound('Customer not found');
}

export const customerOptions = (db: Db, userId: number) => repo.listCustomerOptions(db, userId);

/** Shared shapes returned by the API and rendered by the UI. All money is integer paise. */

export type InvoiceStatus = 'draft' | 'sent' | 'paid';
/** What a person sees: a sent invoice is pending until its due date has passed, then overdue. */
export type DisplayStatus = 'draft' | 'pending' | 'overdue' | 'paid';
export type Role = 'user' | 'admin';
export type AccountStatus = 'active' | 'suspended';
export type InvoiceStyle = 'standard' | 'compact' | 'receipt';
export type Recurrence = 'Weekly' | 'Monthly' | 'Quarterly' | 'Yearly';
export type ReturnType = 'GSTR-1' | 'GSTR-3B';

export const EXPENSE_CATEGORIES = ['Software', 'Rent', 'Contractors', 'Travel', 'Printing', 'Other'] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export interface SessionUser {
  id: number;
  email: string;
  name: string;
  picture: string;
  role: Role;
  status: AccountStatus;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface Customer {
  id: number;
  name: string;
  contact: string;
  email: string;
  phone: string;
  address: string;
  gstin: string;
}

export interface CustomerWithTotals extends Customer {
  invoiceCount: number;
  billed: number;
  outstanding: number;
}

export interface InvoiceItem {
  position: number;
  name: string;
  description: string;
  qty: number;
  rate: number;
  amount: number;
}

export interface InvoiceListRow {
  id: number;
  number: string;
  customerId: number | null;
  customerName: string;
  issueDate: string;
  dueDate: string;
  status: InvoiceStatus;
  displayStatus: DisplayStatus;
  total: number;
  recurEvery: Recurrence | null;
  payReported: boolean;
}

export interface InvoiceDetail {
  id: number;
  number: string;
  publicToken: string;
  customerId: number | null;
  issueDate: string;
  dueDate: string;
  taxBp: number;
  status: InvoiceStatus;
  displayStatus: DisplayStatus;
  paidOn: string | null;
  style: InvoiceStyle;
  payReported: boolean;
  recurEvery: Recurrence | null;
  recurNext: string | null;
  customer: Omit<Customer, 'id'>;
  subtotal: number;
  taxAmount: number;
  cgst: number;
  sgst: number;
  total: number;
  items: InvoiceItem[];
}

export interface BusinessProfile {
  name: string;
  address: string;
  email: string;
  phone: string;
  footer: string;
  upi: string;
  accountName: string;
  accountNumber: string;
  ifsc: string;
  gstin: string;
  logo: string;
  template: InvoiceStyle;
  defaultTaxBp: number;
  invoicePrefix: string;
  nextInvoiceNumber: number;
  notes: { label: string; body: string }[];
}

export interface Expense {
  id: number;
  date: string;
  category: ExpenseCategory;
  name: string;
  amount: number;
  gst: number;
}

export interface DashboardData {
  today: string;
  overdueAmount: number;
  overdueCount: number;
  outstandingAmount: number;
  pendingCount: number;
  paidCount: number;
  draftCount: number;
  collectedThisMonth: number;
  avgDaysToPay: number | null;
  sixMonthIncome: number;
  months: { month: string; amount: number }[];
  recent: InvoiceListRow[];
  upcomingRecurring: { id: number; number: string; customerName: string; nextDate: string; total: number }[];
}

export interface GstSlab {
  taxBp: number;
  invoiceCount: number;
  taxable: number;
  cgst: number;
  sgst: number;
  tax: number;
}

export interface GstReturnStatus {
  type: ReturnType;
  dueDate: string;
  filed: boolean;
  overdue: boolean;
}

export interface GstData {
  month: string;
  today: string;
  invoiceCount: number;
  taxable: number;
  outputTax: number;
  cgst: number;
  sgst: number;
  inputTaxCredit: number;
  payable: number;
  slabs: GstSlab[];
  returns: GstReturnStatus[];
  revenue: number;
  expenses: number;
  profit: number;
  marginPercent: number;
  categories: { category: ExpenseCategory; amount: number }[];
  topItems: { name: string; qty: number; value: number; sharePercent: number }[];
}

export type ReportPreset = 'daily' | 'weekly' | 'monthly' | 'custom' | 'all';

export interface ReportData {
  preset: ReportPreset;
  from: string;
  to: string;
  generatedOn: string;
  invoicedCount: number;
  invoiced: number;
  collected: number;
  outstanding: number;
  gst: number;
  rows: Paged<ReportRow>;
}

export interface ReportRow {
  number: string;
  customerName: string;
  issueDate: string;
  dueDate: string;
  status: DisplayStatus;
  paidOn: string | null;
  subtotal: number;
  taxAmount: number;
  total: number;
}

export type LeaderboardMetric = 'collected' | 'billed' | 'fastest';

export interface CustomerLeader {
  rank: number;
  customerId: number;
  name: string;
  invoiceCount: number;
  billed: number;
  collected: number;
  avgDaysToPay: number | null;
}

export interface AccountLeader {
  rank: number;
  userId: number;
  name: string;
  email: string;
  business: string;
  invoiceCount: number;
  billed: number;
  collected: number;
}

export interface AdminStats {
  totalUsers: number;
  active30d: number;
  new7d: number;
  suspended: number;
  totalInvoices: number;
  totalCollected: number;
  totalOutstanding: number;
}

export interface AdminUserRow {
  id: number;
  email: string;
  name: string;
  business: string;
  role: Role;
  status: AccountStatus;
  createdAt: string;
  lastLoginAt: string | null;
  invoiceCount: number;
  customerCount: number;
  collected: number;
  outstanding: number;
}

export interface AuditEntry {
  id: number;
  userId: number | null;
  actor: string;
  action: string;
  detail: string;
  createdAt: string;
}

export interface PublicInvoice {
  invoice: InvoiceDetail;
  seller: Pick<BusinessProfile, 'name' | 'upi' | 'accountName' | 'accountNumber' | 'ifsc' | 'phone' | 'email' | 'footer' | 'gstin' | 'notes' | 'logo'>;
}

import { divRound } from './money';

/** A line as entered: qty has at most 3 decimals, rate is integer paise per unit. */
export interface LineInput {
  name: string;
  description?: string;
  qty: number;
  rate: number;
}

export interface CalculatedLine extends Required<LineInput> {
  amount: number;
}

export interface InvoiceTotals {
  lines: CalculatedLine[];
  subtotal: number;
  taxBp: number;
  taxAmount: number;
  cgst: number;
  sgst: number;
  total: number;
}

/** qty is stored with 3 decimals; this is its exact integer form (1.25 -> 1250). */
export function qtyToMilli(qty: number): number {
  return Math.round(qty * 1000);
}

/** True when qty has no more than 3 decimal places. */
export function hasValidQtyPrecision(qty: number): boolean {
  return Number.isFinite(qty) && Math.abs(qty * 1000 - Math.round(qty * 1000)) < 1e-6;
}

/** amount = qty x rate, rounded half-up to whole paise. */
export function lineAmount(qty: number, ratePaise: number): number {
  return Number(divRound(BigInt(qtyToMilli(qty)) * BigInt(ratePaise), 1000n));
}

/** GST on a taxable value at a rate in basis points (1800 = 18%), rounded half-up to whole paise. */
export function taxOn(subtotalPaise: number, taxBp: number): number {
  return Number(divRound(BigInt(subtotalPaise) * BigInt(taxBp), 10000n));
}

/** Splits GST into CGST and SGST so that cgst + sgst always equals the tax exactly (no lost paisa). */
export function splitGst(taxAmount: number): { cgst: number; sgst: number } {
  const cgst = Math.floor(taxAmount / 2);
  return { cgst, sgst: taxAmount - cgst };
}

/**
 * The single source of truth for invoice money. The API, the database writes and the invoice form all go
 * through this function, so a total can never differ between screens.
 */
export function calculateInvoice(lines: readonly LineInput[], taxBp: number): InvoiceTotals {
  const calculated = lines.map((line) => ({
    name: line.name,
    description: line.description ?? '',
    qty: line.qty,
    rate: line.rate,
    amount: lineAmount(line.qty, line.rate),
  }));
  const subtotal = calculated.reduce((sum, line) => sum + line.amount, 0);
  const taxAmount = taxOn(subtotal, taxBp);
  const { cgst, sgst } = splitGst(taxAmount);
  return { lines: calculated, subtotal, taxBp, taxAmount, cgst, sgst, total: subtotal + taxAmount };
}

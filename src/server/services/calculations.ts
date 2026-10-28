import { amountInWords } from '@/lib/number-words';
import { calculateInvoice } from '@/lib/invoice-math';

export interface CalculationInput {
  taxBp: number;
  items: { qty: number; rate: number }[];
}

/** What the invoice form shows while typing: authoritative totals, GST split and the amount in words. */
export function calculate(input: CalculationInput) {
  const totals = calculateInvoice(input.items.map((i, n) => ({ name: `item ${n + 1}`, qty: i.qty, rate: i.rate })), input.taxBp);
  return {
    lineAmounts: totals.lines.map((l) => l.amount),
    subtotal: totals.subtotal,
    taxAmount: totals.taxAmount,
    cgst: totals.cgst,
    sgst: totals.sgst,
    total: totals.total,
    totalInWords: amountInWords(totals.total),
  };
}

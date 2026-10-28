/**
 * Money is stored and transported as integer paise (1 rupee = 100 paise). Floating point never touches
 * an amount: conversions go through strings, multiplication through BigInt.
 */

export const PAISE_PER_RUPEE = 100;

/** Parses a rupee amount typed by a person ("1,234.5", "₹ 99") into integer paise, or null if invalid. */
export function parseRupees(input: string): number | null {
  const cleaned = input.replace(/[₹,\s]/g, '');
  const match = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;
  const whole = Number(match[1]);
  const frac = Number((match[2] ?? '').padEnd(2, '0'));
  return whole * PAISE_PER_RUPEE + frac;
}

/** Integer paise to a plain decimal string for form inputs: 123450 -> "1234.50", 120000 -> "1200". */
export function paiseToInput(paise: number): string {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(paise);
  const whole = Math.floor(abs / PAISE_PER_RUPEE);
  const frac = abs % PAISE_PER_RUPEE;
  return frac === 0 ? `${sign}${whole}` : `${sign}${whole}.${String(frac).padStart(2, '0')}`;
}

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 });
const inrFixed = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "₹1,23,456" for whole rupees, "₹1,23,456.50" otherwise. */
export function formatINR(paise: number): string {
  return paise % PAISE_PER_RUPEE === 0 ? inr.format(paise / PAISE_PER_RUPEE) : inrFixed.format(paise / PAISE_PER_RUPEE);
}

/** Always two decimals; for tables where columns must line up. */
export function formatINRFixed(paise: number): string {
  return inrFixed.format(paise / PAISE_PER_RUPEE);
}

/** Rounds a / b to the nearest integer, halves away from zero, using exact integer arithmetic. */
export function divRound(numerator: bigint, denominator: bigint): bigint {
  const negative = numerator < 0n !== denominator < 0n;
  const n = numerator < 0n ? -numerator : numerator;
  const d = denominator < 0n ? -denominator : denominator;
  const q = (n * 2n + d) / (d * 2n);
  return negative ? -q : q;
}

export function basisPointsToPercent(bp: number): string {
  const pct = bp / 100;
  return Number.isInteger(pct) ? String(pct) : pct.toFixed(2).replace(/0+$/, '');
}

export function percentToBasisPoints(percent: number): number {
  return Math.round(percent * 100);
}

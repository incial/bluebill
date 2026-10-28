import { describe, expect, it } from 'vitest';
import { calculateInvoice, hasValidQtyPrecision, lineAmount, splitGst, taxOn } from '@/lib/invoice-math';
import { amountInWords } from '@/lib/number-words';

describe('line amounts', () => {
  it('multiplies exactly and rounds half up to whole paise', () => {
    expect(lineAmount(2, 500_000)).toBe(1_000_000);
    expect(lineAmount(1.5, 333)).toBe(500); // 499.5 -> 500
    expect(lineAmount(0.001, 1)).toBe(0); // below half a paisa
    expect(lineAmount(0.5, 1)).toBe(1); // exactly half rounds up
    expect(lineAmount(3, 3333)).toBe(9999);
  });

  it('never drifts the way floating point does', () => {
    // 0.1 + 0.2 style errors: 1.1 * 3 in floats is 3.3000000000000003
    expect(lineAmount(1.1, 300)).toBe(330);
    expect(lineAmount(1.005, 100_000)).toBe(100_500);
    expect(lineAmount(999_999.999, 99_999_999)).toBe(Math.round(999_999.999 * 99_999_999));
  });

  it('accepts at most three decimals of quantity', () => {
    expect(hasValidQtyPrecision(1.25)).toBe(true);
    expect(hasValidQtyPrecision(1.001)).toBe(true);
    expect(hasValidQtyPrecision(1.0001)).toBe(false);
    expect(hasValidQtyPrecision(Number.NaN)).toBe(false);
  });
});

describe('GST', () => {
  it('rounds tax half up on the taxable value', () => {
    expect(taxOn(10_000, 1800)).toBe(1800);
    expect(taxOn(1, 1800)).toBe(0); // 0.18 paise
    expect(taxOn(3, 1800)).toBe(1); // 0.54 paise rounds up
    expect(taxOn(2_500, 500)).toBe(125);
    expect(taxOn(0, 1800)).toBe(0);
  });

  it('splits into CGST and SGST that always add back to the tax exactly', () => {
    for (let tax = 0; tax <= 2000; tax += 1) {
      const { cgst, sgst } = splitGst(tax);
      expect(cgst + sgst).toBe(tax);
      expect(sgst - cgst).toBeGreaterThanOrEqual(0);
      expect(sgst - cgst).toBeLessThanOrEqual(1);
    }
  });

  it('keeps total = subtotal + tax and the line amounts add up, for many random invoices', () => {
    let seed = 42;
    const rand = () => (seed = (seed * 1_103_515_245 + 12_345) & 0x7fffffff) / 0x7fffffff;
    for (let n = 0; n < 500; n += 1) {
      const lines = Array.from({ length: 1 + Math.floor(rand() * 6) }, (_, i) => ({
        name: `i${i}`,
        qty: Math.round(rand() * 20_000) / 1000 || 0.001,
        rate: Math.floor(rand() * 5_000_000),
      }));
      const taxBp = [0, 500, 1200, 1800, 2800][Math.floor(rand() * 5)] ?? 0;
      const t = calculateInvoice(lines, taxBp);
      expect(t.lines.reduce((s, l) => s + l.amount, 0)).toBe(t.subtotal);
      expect(t.total).toBe(t.subtotal + t.taxAmount);
      expect(t.cgst + t.sgst).toBe(t.taxAmount);
      expect(Number.isInteger(t.total)).toBe(true);
    }
  });
});

describe('amount in words (Indian numbering)', () => {
  it.each([
    [0, 'Rupees Zero only'],
    [100, 'Rupees One only'],
    [5_000, 'Rupees Fifty only'.replace('Fifty', 'Fifty')],
    [123_450, 'Rupees One Thousand Two Hundred and Thirty Four and Fifty Paise only'],
    [10_000_000, 'Rupees One Lakh only'],
    [1_000_000_000, 'Rupees One Crore only'],
    [12_345_678_900, 'Rupees Twelve Crore Thirty Four Lakh Fifty Six Thousand Seven Hundred and Eighty Nine only'],
    [99, 'Rupees Zero and Ninety Nine Paise only'],
    [101, 'Rupees One and One Paise only'],
  ])('%i paise', (paise, words) => {
    expect(amountInWords(paise)).toBe(words);
  });
});

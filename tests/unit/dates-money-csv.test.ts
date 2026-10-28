import { describe, expect, it } from 'vitest';
import { addDays, addMonths, daysBetween, endOfMonth, isIsoDate, nextOccurrence, shiftMonth, todayIST } from '@/lib/dates';
import { formatINR, parseRupees, paiseToInput, divRound } from '@/lib/money';
import { csvCell } from '@/lib/csv';

describe('dates', () => {
  it('validates real calendar dates', () => {
    expect(isIsoDate('2026-02-28')).toBe(true);
    expect(isIsoDate('2026-02-29')).toBe(false);
    expect(isIsoDate('2028-02-29')).toBe(true);
    expect(isIsoDate('2026-13-01')).toBe(false);
    expect(isIsoDate('26-1-1')).toBe(false);
  });

  it('adds months without overflowing into the next month', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-03-31', -1)).toBe('2026-02-28');
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28');
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
    expect(addMonths('2026-10-23', 12)).toBe('2027-10-23');
  });

  it('weekly is exactly seven days and the others are calendar months', () => {
    expect(nextOccurrence('2026-10-30', 'Weekly')).toBe('2026-11-06');
    expect(nextOccurrence('2026-01-31', 'Monthly')).toBe('2026-02-28');
    expect(nextOccurrence('2026-11-30', 'Quarterly')).toBe('2027-02-28');
    expect(nextOccurrence('2028-02-29', 'Yearly')).toBe('2029-02-28');
  });

  it('computes day arithmetic across month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(daysBetween('2026-10-01', '2026-10-15')).toBe(14);
    expect(daysBetween('2026-10-15', '2026-10-01')).toBe(-14);
    expect(endOfMonth('2026-02')).toBe('2026-02-28');
    expect(endOfMonth('2028-02')).toBe('2028-02-29');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  });

  it('uses the Indian calendar day, not the server clock', () => {
    // 22:00 UTC on 22 Oct is already 03:30 on 23 Oct in India.
    expect(todayIST(new Date('2026-10-22T22:00:00Z'))).toBe('2026-10-23');
    expect(todayIST(new Date('2026-10-22T18:29:00Z'))).toBe('2026-10-22');
    expect(todayIST(new Date('2026-10-22T18:30:00Z'))).toBe('2026-10-23');
  });
});

describe('money', () => {
  it('parses what people type', () => {
    expect(parseRupees('1,234.5')).toBe(123_450);
    expect(parseRupees('₹ 99')).toBe(9_900);
    expect(parseRupees('0.07')).toBe(7);
    expect(parseRupees('12.345')).toBeNull();
    expect(parseRupees('abc')).toBeNull();
    expect(parseRupees('-5')).toBeNull();
    expect(parseRupees('')).toBeNull();
  });

  it('round-trips through the form representation', () => {
    for (const paise of [0, 1, 99, 100, 123_450, 1_000_000_00]) expect(parseRupees(paiseToInput(paise))).toBe(paise);
  });

  it('formats in lakh/crore grouping', () => {
    expect(formatINR(12_345_678_00)).toBe('₹1,23,45,678');
    expect(formatINR(123_450)).toBe('₹1,234.50');
    expect(formatINR(0)).toBe('₹0');
  });

  it('divRound rounds half away from zero', () => {
    expect(divRound(5n, 2n)).toBe(3n);
    expect(divRound(-5n, 2n)).toBe(-3n);
    expect(divRound(4n, 3n)).toBe(1n);
    expect(divRound(7n, 1000n)).toBe(0n);
  });
});

describe('csv', () => {
  it('quotes and escapes cells', () => {
    expect(csvCell('a "b", c')).toBe('"a ""b"", c"');
    expect(csvCell(12.5)).toBe('"12.5"');
    expect(csvCell(null)).toBe('""');
  });

  it('neutralises spreadsheet formulas', () => {
    expect(csvCell('=HYPERLINK("http://evil")')).toBe(`"'=HYPERLINK(""http://evil"")"`);
    expect(csvCell('+1')).toBe(`"'+1"`);
    expect(csvCell('@SUM(A1)')).toBe(`"'@SUM(A1)"`);
    expect(csvCell('-2+3')).toBe(`"'-2+3"`);
    expect(csvCell(-5)).toBe('"-5"'); // genuine negative numbers are fine
  });
});

import { describe, expect, it } from 'vitest';
import {
  formatDateKey,
  getMonthGrid,
  isFutureDateKey,
  isValidDateKey,
  parseDateKey,
  shiftDateKey,
  shiftMonth,
} from './dates';

describe('dates', () => {
  it('formats local calendar dates without UTC drift', () => {
    const nearMidnightLocal = new Date(2026, 11, 27, 0, 5, 0);
    expect(formatDateKey(nearMidnightLocal)).toBe('2026-12-27');

    const lateNightLocal = new Date(2026, 0, 1, 23, 55, 0);
    expect(formatDateKey(lateNightLocal)).toBe('2026-01-01');
  });

  it('strictly validates real calendar dates', () => {
    expect(isValidDateKey('2026-12-27')).toBe(true);
    expect(isValidDateKey('2024-02-29')).toBe(true);
    expect(isValidDateKey('2026-02-29')).toBe(false);
    expect(isValidDateKey('2026-13-01')).toBe(false);
    expect(isValidDateKey('2026-12-32')).toBe(false);
    expect(isValidDateKey('27-12-2026')).toBe(false);
    expect(isValidDateKey('')).toBe(false);
  });

  it('shifts dates accurately across month and year boundaries', () => {
    expect(shiftDateKey('2026-12-27', 5)).toBe('2027-01-01');
    expect(shiftDateKey('2026-01-01', -1)).toBe('2025-12-31');
    expect(shiftDateKey('2024-02-28', 1)).toBe('2024-02-29');
    expect(shiftDateKey('2026-02-28', 1)).toBe('2026-03-01');
  });

  it('throws on invalid date keys in parseDateKey', () => {
    expect(() => parseDateKey('2026-02-30')).toThrow();
  });

  it('compares future date keys safely', () => {
    expect(isFutureDateKey('2026-12-28', '2026-12-27')).toBe(true);
    expect(isFutureDateKey('2026-12-27', '2026-12-27')).toBe(false);
    expect(isFutureDateKey('2026-12-26', '2026-12-27')).toBe(false);
  });

  it('builds Monday-first month grids covering every day of the month', () => {
    const grid = getMonthGrid(2026, 11); // December 2026
    expect(grid.length % 7).toBe(0);
    const inMonth = grid.filter((cell) => cell.inCurrentMonth);
    expect(inMonth).toHaveLength(31);
    expect(inMonth[0].dateKey).toBe('2026-12-01');
    expect(inMonth[30].dateKey).toBe('2026-12-31');
    // Dec 1, 2026 is a Tuesday, so Monday Nov 30 precedes it.
    expect(grid[0].dateKey).toBe('2026-11-30');
    expect(grid[0].inCurrentMonth).toBe(false);
  });

  it('shifts months across year boundaries', () => {
    expect(shiftMonth(2026, 11, 1)).toEqual({ year: 2027, monthIndex: 0 });
    expect(shiftMonth(2026, 0, -1)).toEqual({ year: 2025, monthIndex: 11 });
  });
});

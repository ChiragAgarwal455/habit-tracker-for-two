const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Formats a Date into a local calendar key ('YYYY-MM-DD').
 * Intentionally avoids `toISOString()` so dates never shift around midnight
 * in non-UTC timezones (e.g., IST +05:30).
 */
export function formatDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  return `${year}-${month}-${day}`;
}

export function getTodayLocal(): string {
  return formatDateKey(new Date());
}

/**
 * Strictly validates that a string is a real local calendar date ('YYYY-MM-DD').
 */
export function isValidDateKey(value: string): boolean {
  if (!DATE_KEY_REGEX.test(value)) {
    return false;
  }
  const [yearStr, monthStr, dayStr] = value.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  const parsed = new Date(year, month - 1, day);
  return (
    parsed.getFullYear() === year &&
    parsed.getMonth() === month - 1 &&
    parsed.getDate() === day
  );
}

/**
 * Parses a 'YYYY-MM-DD' key into a local Date set at noon to stay immune to DST jumps.
 */
export function parseDateKey(dateKey: string): Date {
  if (!isValidDateKey(dateKey)) {
    throw new Error(`Invalid local date key: "${dateKey}"`);
  }
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(year, month - 1, day, 12, 0, 0, 0);
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const date = parseDateKey(dateKey);
  date.setDate(date.getDate() + deltaDays);
  return formatDateKey(date);
}

export function isFutureDateKey(
  dateKey: string,
  todayKey: string = getTodayLocal(),
): boolean {
  return dateKey > todayKey;
}

export function formatDisplayDate(dateKey: string): string {
  const date = parseDateKey(dateKey);
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(date);
}

export function formatLongDate(dateKey: string): string {
  const date = parseDateKey(dateKey);
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function formatTopicDate(dateKey: string): string {
  const date = parseDateKey(dateKey);
  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatMonthHeading(year: number, monthIndex: number): string {
  const date = new Date(year, monthIndex, 1, 12, 0, 0, 0);
  return new Intl.DateTimeFormat(undefined, {
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export interface MonthCell {
  dateKey: string;
  dayOfMonth: number;
  inCurrentMonth: boolean;
}

/**
 * Generates a Monday-first 6-row (or 5-row) calendar grid covering the given month.
 */
export function getMonthGrid(year: number, monthIndex: number): MonthCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1, 12, 0, 0, 0);
  // Convert Sunday (0) .. Saturday (6) into Monday (0) .. Sunday (6)
  const leadingEmptyDays = (firstOfMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0, 12, 0, 0, 0).getDate();
  const totalSlots = Math.ceil((leadingEmptyDays + daysInMonth) / 7) * 7;

  const cells: MonthCell[] = [];
  for (let i = 0; i < totalSlots; i++) {
    const offset = i - leadingEmptyDays;
    const cellDate = new Date(year, monthIndex, 1 + offset, 12, 0, 0, 0);
    cells.push({
      dateKey: formatDateKey(cellDate),
      dayOfMonth: cellDate.getDate(),
      inCurrentMonth: offset >= 0 && offset < daysInMonth,
    });
  }
  return cells;
}

export function getMonthParts(dateKey: string): { year: number; monthIndex: number } {
  const date = parseDateKey(dateKey);
  return { year: date.getFullYear(), monthIndex: date.getMonth() };
}

export function shiftMonth(
  year: number,
  monthIndex: number,
  deltaMonths: number,
): { year: number; monthIndex: number } {
  const date = new Date(year, monthIndex + deltaMonths, 1, 12, 0, 0, 0);
  return { year: date.getFullYear(), monthIndex: date.getMonth() };
}

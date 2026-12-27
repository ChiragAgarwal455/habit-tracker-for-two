import { resolveProfileHabits } from '../config/habits';
import { getTodayLocal, parseDateKey, shiftDateKey } from './dates';
import type { ProfileEntriesMap, ProfileId, ProfileMeta } from '../types/storage';

export const MILESTONE_THRESHOLDS = [7, 14, 30, 60, 100, 200, 365] as const;

export interface RollingDaySlot {
  dateKey: string;
  done: boolean;
}

export interface HabitConsistency {
  habitId: string;
  label: string;
  /** Oldest to newest across the last 7 local days ending on `todayKey`. */
  last7: RollingDaySlot[];
  rolling7Count: number;
  /** Oldest to newest across the last 28 local days ending on `todayKey`. */
  last28: RollingDaySlot[];
  rolling28Count: number;
  totalDays: number;
  /**
   * Completed days in the current active run under a 1-day grace ("never miss twice") rule.
   * Counts only completed days (missed days never inflate the number).
   * Stops once two consecutive days are missed.
   */
  gentleRunDays: number;
  /** True when the active gentle run bridged at least one single-day gap. */
  usedGraceDay: boolean;
  /** All-time longest run of completed days under the 1-day grace rule. */
  bestRunDays: number;
  /** Highest cumulative milestone threshold reached, or null if below 7 total days. */
  milestone: number | null;
}

export interface DailyTickSlot {
  dateKey: string;
  count: number; // 0..4
}

export interface HeatmapCell {
  dateKey: string;
  count: number; // 0..4
  isFuture: boolean;
}

export interface HeatmapWeekColumn {
  weekStartKey: string;
  monthLabel: string | null;
  cells: HeatmapCell[]; // length 7, Monday (0) .. Sunday (6)
}

export interface ProfileSummary {
  /** Current active-day streak (days with >= 1 habit done, 1-day grace). */
  liveStreak: number;
  usedGraceDay: boolean;
  /** All-time longest active-day streak (1-day grace). */
  bestStreak: number;
  /** Total check-ins in the viewed calendar month. */
  monthTicks: number;
  /** Possible check-ins in the viewed month (elapsed days * 4 for current month, full days * 4 for past months). */
  monthPossibleTicks: number;
  monthPercent: number;
  /** Unique days in the viewed month with >= 1 habit completed. */
  monthDaysLogged: number;
  /** Days in the viewed month with all 4 habits completed. */
  monthPerfectDays: number;
  /** Number of elapsed days considered for the viewed month. */
  monthDaysElapsed: number;
}

function getHighestMilestone(totalDays: number): number | null {
  let highest: number | null = null;
  for (const threshold of MILESTONE_THRESHOLDS) {
    if (totalDays >= threshold) {
      highest = threshold;
    }
  }
  return highest;
}

/**
 * Walks backwards from `todayKey` using a 1-day grace ("never miss twice") rule.
 * Counts only actual completed days so missed days never inflate the run.
 */
function computeCurrentGraceRun(
  completedDates: Set<string>,
  todayKey: string,
): { runDays: number; usedGraceDay: boolean } {
  if (completedDates.size === 0) {
    return { runDays: 0, usedGraceDay: false };
  }

  let runDays = 0;
  let consecutiveMisses = 0;
  let usedGraceDay = false;
  let pendingGraceGap = false;

  const isTodayDone = completedDates.has(todayKey);
  let cursor = isTodayDone ? todayKey : shiftDateKey(todayKey, -1);

  const maxLookback = Math.max(completedDates.size * 3 + 30, 3660);
  for (let i = 0; i < maxLookback; i++) {
    if (completedDates.has(cursor)) {
      runDays++;
      if (pendingGraceGap) {
        usedGraceDay = true;
        pendingGraceGap = false;
      }
      consecutiveMisses = 0;
    } else {
      consecutiveMisses++;
      if (consecutiveMisses >= 2) {
        break;
      }
      if (runDays > 0) {
        pendingGraceGap = true;
      }
    }
    cursor = shiftDateKey(cursor, -1);
  }

  return { runDays, usedGraceDay };
}

/**
 * Computes the all-time longest run under the 1-day grace ("never miss twice") rule.
 * Counts only actual completed days.
 */
export function computeBestGraceRun(completedDates: Set<string>): number {
  if (completedDates.size === 0) return 0;

  const sorted = Array.from(completedDates).sort();
  let best = 1;
  let current = 1;

  for (let i = 1; i < sorted.length; i++) {
    const prevDate = parseDateKey(sorted[i - 1]);
    const currDate = parseDateKey(sorted[i]);
    const diffDays = Math.round(
      (currDate.getTime() - prevDate.getTime()) / (1000 * 60 * 60 * 24),
    );
    // diffDays === 1 is consecutive; diffDays === 2 bridges exactly one missed day.
    if (diffDays <= 2) {
      current++;
    } else {
      current = 1;
    }
    if (current > best) {
      best = current;
    }
  }

  return best;
}

export function getDailyTickCount(
  entries: ProfileEntriesMap,
  profileId: ProfileId,
  dateKey: string,
): number {
  const day = entries[dateKey];
  if (!day) return 0;
  return resolveProfileHabits(profileId).filter((habit) => day[habit.id]?.completed)
    .length;
}

export function computeRollingDailyTicks(
  entries: ProfileEntriesMap,
  profileId: ProfileId,
  days: number = 28,
  todayKey: string = getTodayLocal(),
): DailyTickSlot[] {
  const slots: DailyTickSlot[] = [];
  for (let offset = -(days - 1); offset <= 0; offset++) {
    const dateKey = shiftDateKey(todayKey, offset);
    slots.push({
      dateKey,
      count: getDailyTickCount(entries, profileId, dateKey),
    });
  }
  return slots;
}

/**
 * Builds a Monday-first rolling activity heatmap ending on the week containing `todayKey`.
 */
export function computeActivityHeatmap(
  entries: ProfileEntriesMap,
  profileId: ProfileId,
  weeks: number = 20,
  todayKey: string = getTodayLocal(),
): HeatmapWeekColumn[] {
  const todayDate = parseDateKey(todayKey);
  // Convert Sun(0)..Sat(6) -> Mon(0)..Sun(6)
  const todayWeekdayIndex = (todayDate.getDay() + 6) % 7;
  const currentWeekMonday = shiftDateKey(todayKey, -todayWeekdayIndex);
  const firstMonday = shiftDateKey(currentWeekMonday, -(weeks - 1) * 7);

  const monthFmt = new Intl.DateTimeFormat(undefined, { month: 'short' });
  const columns: HeatmapWeekColumn[] = [];
  let prevMonthKey: string | null = null;

  for (let w = 0; w < weeks; w++) {
    const weekStartKey = shiftDateKey(firstMonday, w * 7);
    const cells: HeatmapCell[] = [];
    let monthLabel: string | null = null;

    for (let d = 0; d < 7; d++) {
      const dateKey = shiftDateKey(weekStartKey, d);
      const isFuture = dateKey > todayKey;
      cells.push({
        dateKey,
        count: isFuture ? 0 : getDailyTickCount(entries, profileId, dateKey),
        isFuture,
      });
    }

    // Label a column when the 1st of a month falls in it, or on the very first column.
    const firstOfMonthCell = cells.find((c) => c.dateKey.endsWith('-01'));
    if (firstOfMonthCell) {
      const monthKey = firstOfMonthCell.dateKey.slice(0, 7);
      if (monthKey !== prevMonthKey) {
        monthLabel = monthFmt.format(parseDateKey(firstOfMonthCell.dateKey)).toUpperCase();
        prevMonthKey = monthKey;
      }
    } else if (w === 0) {
      const monthKey = weekStartKey.slice(0, 7);
      monthLabel = monthFmt.format(parseDateKey(weekStartKey)).toUpperCase();
      prevMonthKey = monthKey;
    }

    columns.push({ weekStartKey, monthLabel, cells });
  }

  return columns;
}

export function computeProfileSummary(
  entries: ProfileEntriesMap,
  profileId: ProfileId,
  viewYear: number,
  viewMonthIndex: number,
  todayKey: string = getTodayLocal(),
): ProfileSummary {
  const habitCount = resolveProfileHabits(profileId).length;
  const activeDates = new Set<string>();

  for (const dateKey of Object.keys(entries)) {
    if (dateKey <= todayKey && getDailyTickCount(entries, profileId, dateKey) > 0) {
      activeDates.add(dateKey);
    }
  }

  const { runDays: liveStreak, usedGraceDay } = computeCurrentGraceRun(
    activeDates,
    todayKey,
  );
  const bestStreak = computeBestGraceRun(activeDates);

  const todayDate = parseDateKey(todayKey);
  const isCurrentMonth =
    viewYear === todayDate.getFullYear() && viewMonthIndex === todayDate.getMonth();
  const isFutureMonth =
    viewYear > todayDate.getFullYear() ||
    (viewYear === todayDate.getFullYear() && viewMonthIndex > todayDate.getMonth());

  const totalDaysInMonth = new Date(viewYear, viewMonthIndex + 1, 0, 12, 0, 0, 0).getDate();
  const monthDaysElapsed = isFutureMonth
    ? 0
    : isCurrentMonth
      ? todayDate.getDate()
      : totalDaysInMonth;

  const monthPrefix = `${viewYear}-${String(viewMonthIndex + 1).padStart(2, '0')}-`;
  let monthTicks = 0;
  let monthDaysLogged = 0;
  let monthPerfectDays = 0;

  for (const dateKey of Object.keys(entries)) {
    if (!dateKey.startsWith(monthPrefix) || dateKey > todayKey) continue;
    const count = getDailyTickCount(entries, profileId, dateKey);
    if (count > 0) {
      monthDaysLogged++;
      monthTicks += count;
    }
    if (count === habitCount) {
      monthPerfectDays++;
    }
  }

  const monthPossibleTicks = monthDaysElapsed * habitCount;
  const monthPercent =
    monthPossibleTicks > 0 ? Math.round((monthTicks / monthPossibleTicks) * 100) : 0;

  return {
    liveStreak,
    usedGraceDay,
    bestStreak,
    monthTicks,
    monthPossibleTicks,
    monthPercent,
    monthDaysLogged,
    monthPerfectDays,
    monthDaysElapsed,
  };
}

export function computeHabitConsistency(
  entries: ProfileEntriesMap,
  habitId: string,
  label: string,
  todayKey: string = getTodayLocal(),
): HabitConsistency {
  const completedDates = new Set<string>();
  for (const [dateKey, day] of Object.entries(entries)) {
    if (dateKey <= todayKey && day[habitId]?.completed) {
      completedDates.add(dateKey);
    }
  }

  const last28: RollingDaySlot[] = [];
  let rolling28Count = 0;
  for (let offset = -27; offset <= 0; offset++) {
    const dateKey = shiftDateKey(todayKey, offset);
    const done = completedDates.has(dateKey);
    if (done) rolling28Count++;
    last28.push({ dateKey, done });
  }

  const last7 = last28.slice(-7);
  const rolling7Count = last7.filter((s) => s.done).length;
  const totalDays = completedDates.size;

  const { runDays: gentleRunDays, usedGraceDay } = computeCurrentGraceRun(
    completedDates,
    todayKey,
  );
  const bestRunDays = computeBestGraceRun(completedDates);

  return {
    habitId,
    label,
    last7,
    rolling7Count,
    last28,
    rolling28Count,
    totalDays,
    gentleRunDays,
    usedGraceDay,
    bestRunDays,
    milestone: getHighestMilestone(totalDays),
  };
}

export function computeProfileConsistency(
  entries: ProfileEntriesMap,
  profileId: ProfileId,
  todayKey: string = getTodayLocal(),
  profileMeta?: ProfileMeta,
): HabitConsistency[] {
  return resolveProfileHabits(profileId, profileMeta).map((habit) =>
    computeHabitConsistency(entries, habit.id, habit.label, todayKey),
  );
}

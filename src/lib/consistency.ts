import { getActiveHabits } from '../config/habits';
import { getTodayLocal, parseDateKey, shiftDateKey } from './dates';
import { getDayMetCount, getDayScore, getHabitProgress, isHabitMet } from './progress';
import type {
  HabitConfig,
  ProfileEntriesMap,
  ProfileMeta,
  TrackerDataV2,
} from '../types/storage';

export const MILESTONE_THRESHOLDS = [7, 14, 30, 60, 100, 200, 365] as const;

export interface RollingDaySlot {
  dateKey: string;
  done: boolean;
  /** Fractional completion in [0, 1] for smooth oklab shading. */
  progress: number;
}

export interface HabitConsistency {
  habitId: string;
  label: string;
  mode: HabitConfig['mode'];
  /** Oldest to newest across the last 7 local days ending on `todayKey`. */
  last7: RollingDaySlot[];
  rolling7Count: number;
  /** Oldest to newest across the last 28 local days ending on `todayKey`. */
  last28: RollingDaySlot[];
  rolling28Count: number;
  totalDays: number;
  /** Completed (goal-met) days in the current active run under a 1-day grace rule. */
  gentleRunDays: number;
  usedGraceDay: boolean;
  bestRunDays: number;
  milestone: number | null;
}

export interface DailyTickSlot {
  dateKey: string;
  /** Mean fractional progress across active habits (0..1). */
  score: number;
  metCount: number;
  totalCount: number;
}

export interface HeatmapCell {
  dateKey: string;
  /** Mean fractional progress across active habits (0..1). */
  score: number;
  metCount: number;
  totalCount: number;
  isFuture: boolean;
}

export interface HeatmapWeekColumn {
  weekStartKey: string;
  monthLabel: string | null;
  cells: HeatmapCell[];
}

export interface ProfileSummary {
  activeHabitCount: number;
  /** Current active-day streak (days with >= 1 met habit or >0 effort, 1-day grace). */
  liveStreak: number;
  usedGraceDay: boolean;
  bestStreak: number;
  /** Mean dayScore across elapsed days in the viewed month (0..100). */
  monthPercent: number;
  /** Total met habit check-ins in the viewed month. */
  monthTicks: number;
  /** Possible check-ins in the viewed month (elapsed days * activeHabitCount). */
  monthPossibleTicks: number;
  /** Unique days in the viewed month with any recorded progress > 0. */
  monthDaysLogged: number;
  /** Days in the viewed month where ALL active habits were fully met. */
  monthPerfectDays: number;
  monthDaysElapsed: number;
}

export interface AlignedDaySlot {
  dateKey: string;
  primaryScore: number;
  partnerScore: number;
  primaryMet: number;
  primaryTotal: number;
  partnerMet: number;
  partnerTotal: number;
}

export interface TogetherSummary {
  primary: ProfileSummary;
  partner: ProfileSummary;
  duoLiveStreak: number;
  duoUsedGraceDay: boolean;
  duoBestStreak: number;
  mutualPerfectDays: number;
  alignedDays30: AlignedDaySlot[];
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

function computeCurrentGraceRun(
  qualifyingDates: Set<string>,
  todayKey: string,
): { runDays: number; usedGraceDay: boolean } {
  if (qualifyingDates.size === 0) {
    return { runDays: 0, usedGraceDay: false };
  }

  let runDays = 0;
  let consecutiveMisses = 0;
  let usedGraceDay = false;
  let pendingGraceGap = false;

  const isTodayDone = qualifyingDates.has(todayKey);
  let cursor = isTodayDone ? todayKey : shiftDateKey(todayKey, -1);

  const maxLookback = Math.max(qualifyingDates.size * 3 + 30, 3660);
  for (let i = 0; i < maxLookback; i++) {
    if (qualifyingDates.has(cursor)) {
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

export function computeBestGraceRun(qualifyingDates: Set<string>): number {
  if (qualifyingDates.size === 0) return 0;

  const sorted = Array.from(qualifyingDates).sort();
  let best = 1;
  let current = 1;

  for (let i = 1; i < sorted.length; i++) {
    const prevDate = parseDateKey(sorted[i - 1]);
    const currDate = parseDateKey(sorted[i]);
    const diffDays = Math.round(
      (currDate.getTime() - prevDate.getTime()) / (1000 * 60 * 60 * 24),
    );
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

export function computeRollingDailyTicks(
  entries: ProfileEntriesMap,
  profileMeta: ProfileMeta,
  days: number = 28,
  todayKey: string = getTodayLocal(),
): DailyTickSlot[] {
  const activeHabits = getActiveHabits(profileMeta);
  const totalCount = activeHabits.length;
  const slots: DailyTickSlot[] = [];

  for (let offset = -(days - 1); offset <= 0; offset++) {
    const dateKey = shiftDateKey(todayKey, offset);
    const day = entries[dateKey];
    slots.push({
      dateKey,
      score: getDayScore(activeHabits, day),
      metCount: getDayMetCount(activeHabits, day),
      totalCount,
    });
  }
  return slots;
}

export function computeActivityHeatmap(
  entries: ProfileEntriesMap,
  profileMeta: ProfileMeta,
  weeks: number = 20,
  todayKey: string = getTodayLocal(),
): HeatmapWeekColumn[] {
  const activeHabits = getActiveHabits(profileMeta);
  const totalCount = activeHabits.length;

  const todayDate = parseDateKey(todayKey);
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
      const day = isFuture ? undefined : entries[dateKey];
      cells.push({
        dateKey,
        score: isFuture ? 0 : getDayScore(activeHabits, day),
        metCount: isFuture ? 0 : getDayMetCount(activeHabits, day),
        totalCount,
        isFuture,
      });
    }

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
  profileMeta: ProfileMeta,
  viewYear: number,
  viewMonthIndex: number,
  todayKey: string = getTodayLocal(),
): ProfileSummary {
  const activeHabits = getActiveHabits(profileMeta);
  const activeHabitCount = activeHabits.length;

  // For active-day streaks, a day qualifies when at least one active habit is fully met.
  const streakDates = new Set<string>();
  for (const [dateKey, day] of Object.entries(entries)) {
    if (dateKey <= todayKey && getDayMetCount(activeHabits, day) > 0) {
      streakDates.add(dateKey);
    }
  }

  const { runDays: liveStreak, usedGraceDay } = computeCurrentGraceRun(
    streakDates,
    todayKey,
  );
  const bestStreak = computeBestGraceRun(streakDates);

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
  let monthScoreSum = 0;
  let monthDaysLogged = 0;
  let monthPerfectDays = 0;

  for (const [dateKey, day] of Object.entries(entries)) {
    if (!dateKey.startsWith(monthPrefix) || dateKey > todayKey) continue;
    const score = getDayScore(activeHabits, day);
    const met = getDayMetCount(activeHabits, day);
    if (score > 0 || met > 0) {
      monthDaysLogged++;
      monthScoreSum += score;
      monthTicks += met;
    }
    if (activeHabitCount > 0 && met === activeHabitCount) {
      monthPerfectDays++;
    }
  }

  const monthPossibleTicks = monthDaysElapsed * activeHabitCount;
  // Month % reflects exact fractional effort (so 1800/2000 steps boosts Month %!).
  const monthPercent =
    monthDaysElapsed > 0 && activeHabitCount > 0
      ? Math.round((monthScoreSum / monthDaysElapsed) * 100)
      : 0;

  return {
    activeHabitCount,
    liveStreak,
    usedGraceDay,
    bestStreak,
    monthPercent,
    monthTicks,
    monthPossibleTicks,
    monthDaysLogged,
    monthPerfectDays,
    monthDaysElapsed,
  };
}

export function computeHabitConsistency(
  entries: ProfileEntriesMap,
  habit: HabitConfig,
  todayKey: string = getTodayLocal(),
): HabitConsistency {
  const metDates = new Set<string>();
  for (const [dateKey, day] of Object.entries(entries)) {
    if (dateKey <= todayKey && isHabitMet(habit, day[habit.id])) {
      metDates.add(dateKey);
    }
  }

  const last28: RollingDaySlot[] = [];
  let rolling28Count = 0;
  for (let offset = -27; offset <= 0; offset++) {
    const dateKey = shiftDateKey(todayKey, offset);
    const state = entries[dateKey]?.[habit.id];
    const done = isHabitMet(habit, state);
    const progress = getHabitProgress(habit, state);
    if (done) rolling28Count++;
    last28.push({ dateKey, done, progress });
  }

  const last7 = last28.slice(-7);
  const rolling7Count = last7.filter((s) => s.done).length;
  const totalDays = metDates.size;

  const { runDays: gentleRunDays, usedGraceDay } = computeCurrentGraceRun(
    metDates,
    todayKey,
  );
  const bestRunDays = computeBestGraceRun(metDates);

  return {
    habitId: habit.id,
    label: habit.label,
    mode: habit.mode,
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
  profileMeta: ProfileMeta,
  todayKey: string = getTodayLocal(),
): HabitConsistency[] {
  return getActiveHabits(profileMeta).map((habit) =>
    computeHabitConsistency(entries, habit, todayKey),
  );
}

/** Computes shared side-by-side metrics for the `History → Us` view. */
export function computeTogetherSummary(
  data: TrackerDataV2,
  viewYear: number,
  viewMonthIndex: number,
  todayKey: string = getTodayLocal(),
): TogetherSummary {
  const primaryActive = getActiveHabits(data.profiles.primary);
  const partnerActive = getActiveHabits(data.profiles.partner);

  const primary = computeProfileSummary(
    data.entries.primary,
    data.profiles.primary,
    viewYear,
    viewMonthIndex,
    todayKey,
  );
  const partner = computeProfileSummary(
    data.entries.partner,
    data.profiles.partner,
    viewYear,
    viewMonthIndex,
    todayKey,
  );

  // Duo streak: dates where BOTH profiles met at least 1 active habit.
  const allDates = new Set([
    ...Object.keys(data.entries.primary),
    ...Object.keys(data.entries.partner),
  ]);
  const duoDates = new Set<string>();
  const monthPrefix = `${viewYear}-${String(viewMonthIndex + 1).padStart(2, '0')}-`;
  let mutualPerfectDays = 0;

  for (const dateKey of allDates) {
    if (dateKey > todayKey) continue;
    const pMet = getDayMetCount(primaryActive, data.entries.primary[dateKey]);
    const hMet = getDayMetCount(partnerActive, data.entries.partner[dateKey]);
    if (pMet > 0 && hMet > 0) {
      duoDates.add(dateKey);
    }
    if (
      dateKey.startsWith(monthPrefix) &&
      primaryActive.length > 0 &&
      partnerActive.length > 0 &&
      pMet === primaryActive.length &&
      hMet === partnerActive.length
    ) {
      mutualPerfectDays++;
    }
  }

  const { runDays: duoLiveStreak, usedGraceDay: duoUsedGraceDay } =
    computeCurrentGraceRun(duoDates, todayKey);
  const duoBestStreak = computeBestGraceRun(duoDates);

  const alignedDays30: AlignedDaySlot[] = [];
  for (let offset = -29; offset <= 0; offset++) {
    const dateKey = shiftDateKey(todayKey, offset);
    const pDay = data.entries.primary[dateKey];
    const hDay = data.entries.partner[dateKey];
    alignedDays30.push({
      dateKey,
      primaryScore: getDayScore(primaryActive, pDay),
      partnerScore: getDayScore(partnerActive, hDay),
      primaryMet: getDayMetCount(primaryActive, pDay),
      primaryTotal: primaryActive.length,
      partnerMet: getDayMetCount(partnerActive, hDay),
      partnerTotal: partnerActive.length,
    });
  }

  return {
    primary,
    partner,
    duoLiveStreak,
    duoUsedGraceDay,
    duoBestStreak,
    mutualPerfectDays,
    alignedDays30,
  };
}

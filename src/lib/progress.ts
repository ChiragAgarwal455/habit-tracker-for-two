import type {
  DailyHabitState,
  DayEntryMap,
  HabitConfig,
  ProfileAccent,
} from '../types/storage';

const ACCENT_HEX: Record<ProfileAccent, string> = {
  sage: '#3f6b5b',
  clay: '#a65d46',
};

const BASE_SAND_HEX = '#f2ece2';
const BASE_BORDER_HEX = '#e6dfd4';

/** Clamps a numeric ratio cleanly into [0, 1]. */
export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

/**
 * Returns a habit's fractional completion in [0, 1].
 * - Checkbox mode: 1 if completed, else 0.
 * - Target mode: clamp(value / target, 0, 1) — e.g. 1800 / 2000 = 0.90.
 */
export function getHabitProgress(
  habit: HabitConfig,
  state: DailyHabitState | undefined,
): number {
  if (!state) return 0;
  if (habit.mode === 'target') {
    const target = habit.target && habit.target > 0 ? habit.target : 1;
    if (typeof state.value === 'number' && Number.isFinite(state.value) && state.value > 0) {
      return clamp01(state.value / target);
    }
    return state.completed ? 1 : 0;
  }
  return state.completed ? 1 : 0;
}

/**
 * Completion rule used for checkmarks, streaks, and Perfect Days:
 * - Checkbox mode: checked === true.
 * - Target mode: any positive progress (value > 0) counts toward completion & streaks,
 *   while `getHabitProgress()` stays fractional (e.g. 1800 / 2000 = 0.90) for gradients & Month %.
 */
export function isHabitMet(
  habit: HabitConfig,
  state: DailyHabitState | undefined,
): boolean {
  if (!state) return false;
  if (habit.mode === 'target') {
    if (typeof state.value === 'number' && Number.isFinite(state.value)) {
      return state.value > 0;
    }
    return state.completed;
  }
  return state.completed;
}

/** Mean fractional progress across all active habits for a single day (0..1). */
export function getDayScore(
  activeHabits: readonly HabitConfig[],
  dayEntries: DayEntryMap | undefined,
): number {
  if (activeHabits.length === 0) return 0;
  let total = 0;
  for (const habit of activeHabits) {
    total += getHabitProgress(habit, dayEntries?.[habit.id]);
  }
  return clamp01(total / activeHabits.length);
}

/** Integer count of active habits fully met on a single day. */
export function getDayMetCount(
  activeHabits: readonly HabitConfig[],
  dayEntries: DayEntryMap | undefined,
): number {
  let count = 0;
  for (const habit of activeHabits) {
    if (isHabitMet(habit, dayEntries?.[habit.id])) {
      count++;
    }
  }
  return count;
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat(undefined, {
    maximumFractionDigits: Number.isInteger(value) ? 0 : 1,
  }).format(value);
}

export function formatHabitValue(habit: HabitConfig, value: number | null | undefined): string {
  const safeVal = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  const target = habit.target && habit.target > 0 ? habit.target : 1;
  const unitSuffix = habit.unit ? ` ${habit.unit}` : '';
  return `${formatNumber(safeVal)} / ${formatNumber(target)}${unitSuffix}`;
}

/**
 * Generates smooth, perceptually uniform heatmap/matrix cell colors using CSS `color-mix(in oklab, ...)`.
 * - ratio === 0: neutral sand
 * - 0 < ratio <= 1: smoothly mixes 18% .. 100% of the profile accent into sand
 */
export function getIntensityColor(
  ratio: number,
  accent: ProfileAccent,
): { backgroundColor: string; borderColor: string } {
  const clamped = clamp01(ratio);
  if (clamped <= 0) {
    return {
      backgroundColor: BASE_SAND_HEX,
      borderColor: BASE_BORDER_HEX,
    };
  }

  const accentHex = ACCENT_HEX[accent];
  const mixPct = Math.round(18 + clamped * 82); // 18% .. 100%
  const borderMixPct = Math.min(100, mixPct + 12);

  return {
    backgroundColor: `color-mix(in oklab, ${accentHex} ${mixPct}%, ${BASE_SAND_HEX})`,
    borderColor: `color-mix(in oklab, ${accentHex} ${borderMixPct}%, ${BASE_BORDER_HEX})`,
  };
}

/** Soft translucent wash for Today habit cards reflecting exact partial fill. */
export function getCardFillColor(ratio: number, accent: ProfileAccent): string {
  const clamped = clamp01(ratio);
  if (clamped <= 0) return 'transparent';
  const accentHex = ACCENT_HEX[accent];
  const opacityPct = Math.round(8 + clamped * 14); // 8% .. 22% gentle wash
  return `color-mix(in oklab, ${accentHex} ${opacityPct}%, transparent)`;
}

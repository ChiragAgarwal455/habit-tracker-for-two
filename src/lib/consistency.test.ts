import { describe, expect, it } from 'vitest';
import {
  computeActivityHeatmap,
  computeBestGraceRun,
  computeHabitConsistency,
  computeProfileConsistency,
  computeProfileSummary,
  computeRollingDailyTicks,
} from './consistency';
import type { ProfileEntriesMap } from '../types/storage';

function seedDays(habitId: string, dates: string[]): ProfileEntriesMap {
  const entries: ProfileEntriesMap = {};
  for (const d of dates) {
    entries[d] = { [habitId]: { completed: true } };
  }
  return entries;
}

describe('consistency', () => {
  const today = '2026-12-27';

  it('returns calm zeroes and null milestone when no history exists', () => {
    const result = computeHabitConsistency({}, 'duolingo', 'Duolingo', today);
    expect(result.rolling7Count).toBe(0);
    expect(result.rolling28Count).toBe(0);
    expect(result.totalDays).toBe(0);
    expect(result.gentleRunDays).toBe(0);
    expect(result.bestRunDays).toBe(0);
    expect(result.usedGraceDay).toBe(false);
    expect(result.milestone).toBeNull();
    expect(result.last7).toHaveLength(7);
    expect(result.last28).toHaveLength(28);
    expect(result.last7[0].dateKey).toBe('2026-12-21');
    expect(result.last7[6].dateKey).toBe('2026-12-27');
    expect(result.last28[0].dateKey).toBe('2026-11-30');
  });

  it('does not break the active run if today is simply not logged yet', () => {
    const entries = seedDays('reading', ['2026-12-24', '2026-12-25', '2026-12-26']);
    const result = computeHabitConsistency(entries, 'reading', 'Reading', today);
    expect(result.gentleRunDays).toBe(3);
    expect(result.bestRunDays).toBe(3);
    expect(result.usedGraceDay).toBe(false);
    expect(result.rolling7Count).toBe(3);
  });

  it('bridges a single missed day under the 1-day grace rule without inflating count', () => {
    const entries = seedDays('leetcode', [
      '2026-12-23',
      '2026-12-24',
      // Missed Dec 25 (single day gap)
      '2026-12-26',
      '2026-12-27',
    ]);
    const result = computeHabitConsistency(entries, 'leetcode', 'LeetCode', today);
    expect(result.gentleRunDays).toBe(4);
    expect(result.bestRunDays).toBe(4);
    expect(result.usedGraceDay).toBe(true);
    expect(result.totalDays).toBe(4);
    expect(result.rolling7Count).toBe(4);
  });

  it('stops the active run after two consecutive missed days while preserving best run and totals', () => {
    const entries = seedDays('journaling', [
      '2026-12-20',
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
      // Missed Dec 24 & Dec 25 (2 consecutive misses)
      '2026-12-26',
      '2026-12-27',
    ]);
    const result = computeHabitConsistency(entries, 'journaling', 'Journaling', today);
    expect(result.gentleRunDays).toBe(2);
    expect(result.bestRunDays).toBe(4);
    expect(result.usedGraceDay).toBe(false);
    expect(result.totalDays).toBe(6);
    expect(result.rolling7Count).toBe(5);
  });

  it('computes highest cumulative soft milestone without resetting after gaps', () => {
    const dates = [
      '2026-11-01',
      '2026-11-02',
      '2026-11-03',
      '2026-11-04',
      '2026-11-05',
      '2026-11-06',
      '2026-11-07',
    ];
    const entries = seedDays('exercise', dates);
    const result = computeHabitConsistency(entries, 'exercise', 'Exercise', today);
    expect(result.totalDays).toBe(7);
    expect(result.gentleRunDays).toBe(0);
    expect(result.bestRunDays).toBe(7);
    expect(result.milestone).toBe(7);
  });

  it('computes best grace run accurately across gaps', () => {
    const set = new Set([
      '2026-12-01',
      '2026-12-03', // bridged
      '2026-12-04',
      '2026-12-06', // bridged
      // 3-day gap
      '2026-12-10',
      '2026-12-11',
    ]);
    expect(computeBestGraceRun(set)).toBe(4);
    expect(computeBestGraceRun(new Set())).toBe(0);
  });

  it('builds a 20-week Monday-first activity heatmap with 0..4 counts and no future counts', () => {
    const entries: ProfileEntriesMap = {
      '2026-12-27': {
        duolingo: { completed: true },
        leetcode: { completed: true },
        reading: { completed: true },
        journaling: { completed: true },
      },
      '2026-12-25': {
        duolingo: { completed: true },
      },
    };
    const cols = computeActivityHeatmap(entries, 'primary', 20, today);
    expect(cols).toHaveLength(20);
    expect(cols[0].cells).toHaveLength(7);
    expect(cols[0].monthLabel).toBeTruthy();

    const lastWeek = cols[19];
    // Dec 27, 2026 is a Sunday -> index 6 in Monday-first week.
    expect(lastWeek.cells[6]).toEqual({
      dateKey: '2026-12-27',
      count: 4,
      isFuture: false,
    });
    expect(lastWeek.cells[4]).toEqual({
      dateKey: '2026-12-25',
      count: 1,
      isFuture: false,
    });
  });

  it('computes monthly profile summary including ticks, percent, active days, perfect days, and streaks', () => {
    const entries: ProfileEntriesMap = {
      '2026-12-25': {
        duolingo: { completed: true },
        leetcode: { completed: true },
      },
      // Dec 26 missed (1-day grace bridge)
      '2026-12-27': {
        duolingo: { completed: true },
        leetcode: { completed: true },
        reading: { completed: true },
        journaling: { completed: true },
      },
    };
    const summary = computeProfileSummary(entries, 'primary', 2026, 11, today);
    expect(summary.liveStreak).toBe(2);
    expect(summary.usedGraceDay).toBe(true);
    expect(summary.bestStreak).toBe(2);
    expect(summary.monthTicks).toBe(6);
    expect(summary.monthDaysElapsed).toBe(27);
    expect(summary.monthPossibleTicks).toBe(108);
    expect(summary.monthPercent).toBe(Math.round((6 / 108) * 100));
    expect(summary.monthDaysLogged).toBe(2);
    expect(summary.monthPerfectDays).toBe(1);
  });

  it('computes rolling daily ticks across 28 days', () => {
    const ticks = computeRollingDailyTicks(
      { '2026-12-27': { duolingo: { completed: true }, reading: { completed: true } } },
      'primary',
      28,
      today,
    );
    expect(ticks).toHaveLength(28);
    expect(ticks[0].dateKey).toBe('2026-11-30');
    expect(ticks[27]).toEqual({ dateKey: '2026-12-27', count: 2 });
  });

  it('keeps both profiles strictly isolated when computing profile consistency', () => {
    const primaryEntries = seedDays('duolingo', ['2026-12-27']);
    const primaryStats = computeProfileConsistency(primaryEntries, 'primary', today);
    expect(primaryStats).toHaveLength(4);
    expect(primaryStats.find((s) => s.habitId === 'duolingo')?.totalDays).toBe(1);
    expect(primaryStats.find((s) => s.habitId === 'reading')?.totalDays).toBe(0);
  });
});

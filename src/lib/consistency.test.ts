import { describe, expect, it } from 'vitest';
import { createDefaultHabits } from '../config/habits';
import {
  computeActivityHeatmap,
  computeBestGraceRun,
  computeHabitConsistency,
  computeProfileSummary,
  computeRollingDailyTicks,
  computeTogetherSummary,
} from './consistency';
import { createEmptyData } from './storage';
import type { ProfileMeta } from '../types/storage';

function makeMeta(extra: ProfileMeta['habits'] = []): ProfileMeta {
  return {
    name: 'Me',
    habits: [...createDefaultHabits('primary'), ...extra],
  };
}

describe('consistency (dynamic habits + partial progress + Us)', () => {
  const today = '2026-12-27';

  it('returns calm zeroes when no history exists', () => {
    const meta = makeMeta();
    const res = computeHabitConsistency({}, meta.habits[0], today);
    expect(res.rolling7Count).toBe(0);
    expect(res.rolling28Count).toBe(0);
    expect(res.totalDays).toBe(0);
    expect(res.gentleRunDays).toBe(0);
    expect(res.bestRunDays).toBe(0);
    expect(res.milestone).toBeNull();
  });

  it('counts partial target progress toward completion and streaks while keeping fractional Month %', () => {
    const meta: ProfileMeta = {
      name: 'Me',
      habits: [
        {
          id: 'steps',
          label: 'Steps',
          description: '',
          mode: 'target',
          target: 2000,
          step: 100,
          unit: 'steps',
          hasTopic: false,
        },
      ],
    };
    const entries = {
      '2026-12-26': { steps: { completed: true, value: 1800 } }, // 90% partial, counts for streak!
      '2026-12-27': { steps: { completed: true, value: 2000 } }, // 100%
    };

    const habitStat = computeHabitConsistency(entries, meta.habits[0], today);
    expect(habitStat.gentleRunDays).toBe(2);
    expect(habitStat.totalDays).toBe(2);
    expect(habitStat.last7[5].progress).toBeCloseTo(0.9);
    expect(habitStat.last7[6].progress).toBe(1);

    const summary = computeProfileSummary(entries, meta, 2026, 11, today);
    expect(summary.monthPerfectDays).toBe(2);
    // (0.9 + 1.0) / 27 elapsed days = 7%
    expect(summary.monthPercent).toBe(Math.round((1.9 / 27) * 100));
  });

  it('bridges single missed day under 1-day grace and stops at 2 consecutive misses', () => {
    const habit = createDefaultHabits('primary')[0];
    const entries = {
      '2026-12-20': { duolingo: { completed: true } },
      '2026-12-21': { duolingo: { completed: true } },
      '2026-12-22': { duolingo: { completed: true } },
      '2026-12-25': { duolingo: { completed: true } },
      '2026-12-27': { duolingo: { completed: true } },
    };
    const res = computeHabitConsistency(entries, habit, today);
    expect(res.gentleRunDays).toBe(2);
    expect(res.usedGraceDay).toBe(true);
    expect(res.bestRunDays).toBe(3);
    expect(res.totalDays).toBe(5);
  });

  it('computes best grace run accurately across gaps', () => {
    const set = new Set([
      '2026-12-01',
      '2026-12-03',
      '2026-12-04',
      '2026-12-06',
      '2026-12-10',
    ]);
    expect(computeBestGraceRun(set)).toBe(4);
  });

  it('builds 20-week heatmap and 28-day ticks with fractional scores', () => {
    const meta = makeMeta([
      {
        id: 'steps',
        label: 'Steps',
        description: '',
        mode: 'target',
        target: 2000,
        step: 100,
        unit: 'steps',
        hasTopic: false,
      },
    ]);
    const entries = {
      '2026-12-27': {
        duolingo: { completed: true },
        leetcode: { completed: true },
        reading: { completed: true },
        journaling: { completed: true },
        steps: { completed: false, value: 1000 },
      },
    };
    const cols = computeActivityHeatmap(entries, meta, 20, today);
    expect(cols).toHaveLength(20);
    expect(cols[19].cells[6].score).toBeCloseTo(4.5 / 5);
    expect(cols[19].cells[6].metCount).toBe(5);
    expect(cols[19].cells[6].totalCount).toBe(5);

    const ticks = computeRollingDailyTicks(entries, meta, 28, today);
    expect(ticks).toHaveLength(28);
    expect(ticks[27].score).toBeCloseTo(4.5 / 5);
  });

  it('computes shared Us summary (duo streak, mutual perfect days, 30 aligned days)', () => {
    const data = createEmptyData();
    data.profiles.primary.habits = [data.profiles.primary.habits[0]];
    data.profiles.partner.habits = [data.profiles.partner.habits[0]];

    data.entries.primary['2026-12-25'] = { duolingo: { completed: true } };
    data.entries.partner['2026-12-25'] = { exercise: { completed: true } };
    data.entries.primary['2026-12-27'] = { duolingo: { completed: true } };
    data.entries.partner['2026-12-27'] = { exercise: { completed: true } };

    const together = computeTogetherSummary(data, 2026, 11, today);
    expect(together.duoLiveStreak).toBe(2);
    expect(together.duoUsedGraceDay).toBe(true);
    expect(together.mutualPerfectDays).toBe(2);
    expect(together.alignedDays30).toHaveLength(30);
    expect(together.alignedDays30[29].primaryScore).toBe(1);
    expect(together.alignedDays30[29].partnerScore).toBe(1);
  });
});

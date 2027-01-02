import { describe, expect, it } from 'vitest';
import {
  formatHabitValue,
  getCardFillColor,
  getDayMetCount,
  getDayScore,
  getHabitProgress,
  getIntensityColor,
  isHabitMet,
} from './progress';
import type { HabitConfig } from '../types/storage';

const stepsHabit: HabitConfig = {
  id: 'steps',
  label: 'Steps',
  description: 'Daily walk',
  mode: 'target',
  target: 2000,
  unit: 'steps',
  step: 100,
  hasTopic: false,
};

const readHabit: HabitConfig = {
  id: 'read',
  label: 'Reading',
  description: '1 page',
  mode: 'checkbox',
  hasTopic: false,
};

describe('progress math & oklab colors', () => {
  it('computes fractional ratios for partial and exceeded target values', () => {
    expect(getHabitProgress(stepsHabit, undefined)).toBe(0);
    expect(getHabitProgress(stepsHabit, { completed: false, value: 1800 })).toBeCloseTo(0.9);
    // Any positive value counts as completed / streak-eligible while keeping 0.9 gradient ratio.
    expect(isHabitMet(stepsHabit, { completed: false, value: 1800 })).toBe(true);
    expect(isHabitMet(stepsHabit, { completed: false, value: 0 })).toBe(false);

    expect(getHabitProgress(stepsHabit, { completed: true, value: 2000 })).toBe(1);
    expect(isHabitMet(stepsHabit, { completed: false, value: 2000 })).toBe(true);

    // Exceeding target caps visual ratio at 1.0
    expect(getHabitProgress(stepsHabit, { completed: true, value: 2600 })).toBe(1);
    expect(isHabitMet(stepsHabit, { completed: true, value: 2600 })).toBe(true);
  });

  it('computes dayScore mean and met count dynamically across mixed habits', () => {
    const active = [readHabit, stepsHabit];
    const day = {
      read: { completed: true },
      steps: { completed: false, value: 1800 },
    };
    expect(getDayScore(active, day)).toBeCloseTo(0.95);
    expect(getDayMetCount(active, day)).toBe(2);

    expect(getDayScore([], day)).toBe(0);
  });

  it('formats numeric target values cleanly', () => {
    expect(formatHabitValue(stepsHabit, 1800)).toBe('1,800 / 2,000 steps');
    expect(formatHabitValue(stepsHabit, undefined)).toBe('0 / 2,000 steps');
  });

  it('generates neutral sand at 0 and smooth oklab mixes above 0', () => {
    expect(getIntensityColor(0, 'sage').backgroundColor).toBe('#f2ece2');
    const partial = getIntensityColor(0.9, 'sage');
    expect(partial.backgroundColor).toContain('color-mix(in oklab');
    expect(partial.backgroundColor).toContain('#3f6b5b');
    expect(getCardFillColor(0, 'clay')).toBe('transparent');
    expect(getCardFillColor(0.5, 'clay')).toContain('color-mix(in oklab');
  });
});

import { describe, expect, it } from 'vitest';
import { createEmptyData } from './storage';
import { getTopicsStudied } from './topics';

describe('getTopicsStudied', () => {
  it('returns an empty array when no topics have been entered', () => {
    const data = createEmptyData();
    data.entries.partner['2026-12-27'] = {
      researchStats: { completed: true },
    };
    expect(getTopicsStudied(data)).toEqual([]);
  });

  it('sorts entered topics newest-first and preserves duplicate topics across dates', () => {
    const data = createEmptyData();
    data.entries.partner['2026-12-20'] = {
      researchStats: { completed: true, topic: 'Hypothesis testing' },
    };
    data.entries.partner['2026-12-25'] = {
      researchStats: { completed: true, topic: 'Sampling methods' },
    };
    data.entries.partner['2026-12-27'] = {
      researchStats: { completed: true, topic: 'Hypothesis testing' },
    };
    data.entries.partner['2026-12-22'] = {
      researchStats: { completed: true, topic: '   ' },
    };

    expect(getTopicsStudied(data)).toEqual([
      { dateKey: '2026-12-27', topic: 'Hypothesis testing' },
      { dateKey: '2026-12-25', topic: 'Sampling methods' },
      { dateKey: '2026-12-20', topic: 'Hypothesis testing' },
    ]);
  });
});

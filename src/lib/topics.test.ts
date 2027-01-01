import { describe, expect, it } from 'vitest';
import { createEmptyData } from './storage';
import { countAllNotesForProfile, getNoteFolders } from './topics';

describe('getNoteFolders', () => {
  it('segregates notes into separate folders per topic-enabled habit and keeps duplicates', () => {
    const data = createEmptyData();
    data.profiles.partner.habits.push({
      id: 'caseStudies',
      label: 'Case Studies',
      description: 'Daily review',
      mode: 'target',
      target: 60,
      step: 15,
      unit: 'min',
      hasTopic: true,
    });

    data.entries.partner['2026-12-20'] = {
      researchStats: { completed: true, topic: 'Hypothesis testing' },
      caseStudies: { completed: false, value: 45, topic: 'Case A' },
    };
    data.entries.partner['2026-12-27'] = {
      researchStats: { completed: true, topic: 'Hypothesis testing' },
    };

    const folders = getNoteFolders(data, 'partner');
    expect(folders).toHaveLength(2);
    expect(folders[0].label).toBe('Research and statistics study');
    expect(folders[0].status).toBe('active');
    expect(folders[0].entries).toHaveLength(2);
    expect(folders[0].entries[0].dateKey).toBe('2026-12-27');

    expect(folders[1].label).toBe('Case Studies');
    expect(folders[1].entries[0]).toMatchObject({
      dateKey: '2026-12-20',
      topic: 'Case A',
      value: 45,
      target: 60,
      unit: 'min',
    });
    expect(countAllNotesForProfile(data, 'partner')).toBe(3);
  });

  it('preserves folders forever when hasTopic is turned off, archived, or orphaned', () => {
    const data = createEmptyData();
    data.profiles.partner.habits = data.profiles.partner.habits.map((h) =>
      h.id === 'researchStats' ? { ...h, hasTopic: false } : h,
    );
    data.profiles.partner.habits.push({
      id: 'oldStudy',
      label: 'Old Study',
      description: '',
      mode: 'checkbox',
      hasTopic: true,
      archived: true,
    });
    data.profiles.partner.habitLabels = { removedHabit: 'Legacy Notes' };

    data.entries.partner['2027-01-01'] = {
      researchStats: { completed: true, topic: 'Still safe' },
      oldStudy: { completed: true, topic: 'Archived note' },
      removedHabit: { completed: true, topic: 'Orphaned note' },
    };

    const folders = getNoteFolders(data, 'partner');
    expect(folders.map((f) => ({ label: f.label, status: f.status }))).toEqual([
      { label: 'Research and statistics study', status: 'topic-disabled' },
      { label: 'Old Study', status: 'archived' },
      { label: 'Legacy Notes', status: 'orphaned' },
    ]);
  });
});

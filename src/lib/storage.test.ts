import { describe, expect, it } from 'vitest';
import { APP_CONFIG, PROFILE_CONFIGS } from '../config/habits';
import {
  createEmptyData,
  loadTrackerData,
  mergeTrackerData,
  saveTrackerData,
  serializeBackup,
  validateImportPayload,
} from './storage';

function createMemoryStorage(initial: Record<string, string> = {}): Storage {
  const store = new Map(Object.entries(initial));
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key) => store.get(key) ?? null,
    key: (index) => Array.from(store.keys())[index] ?? null,
    removeItem: (key) => {
      store.delete(key);
    },
    setItem: (key, value) => {
      store.set(key, value);
    },
  };
}

describe('config invariants', () => {
  it('defines exactly 4 habits per profile with only researchStats allowing a topic', () => {
    expect(PROFILE_CONFIGS.primary.habits).toHaveLength(4);
    expect(PROFILE_CONFIGS.partner.habits).toHaveLength(4);

    expect(PROFILE_CONFIGS.primary.habits.every((h) => !h.hasTopic)).toBe(true);
    const topicHabits = PROFILE_CONFIGS.partner.habits.filter((h) => h.hasTopic);
    expect(topicHabits).toHaveLength(1);
    expect(topicHabits[0].id).toBe('researchStats');
  });

  it('uses neutral default profile names and includes the 30-minute exercise goal', () => {
    expect(PROFILE_CONFIGS.primary.defaultName).toBe('Me');
    expect(PROFILE_CONFIGS.partner.defaultName).toBe('Her');
    const exercise = PROFILE_CONFIGS.partner.habits.find((h) => h.id === 'exercise');
    expect(exercise?.description).toContain('30');
  });
});

describe('storage', () => {
  it('loads empty data when localStorage has no entry', () => {
    const storage = createMemoryStorage();
    const result = loadTrackerData(storage);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.recoveredFromEmpty).toBe(true);
      expect(result.data.entries.primary).toEqual({});
      expect(result.data.entries.partner).toEqual({});
    }
  });

  it('saves and reloads valid tracker data identically', () => {
    const storage = createMemoryStorage();
    const data = createEmptyData('2026-12-27T10:00:00.000Z');
    data.profiles.primary.name = 'Alex';
    data.entries.primary['2026-12-27'] = {
      duolingo: { completed: true },
    };
    data.entries.partner['2026-12-27'] = {
      researchStats: { completed: true, topic: 'Chi-square test' },
    };

    expect(saveTrackerData(data, storage).ok).toBe(true);
    const loaded = loadTrackerData(storage);
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.recoveredFromEmpty).toBe(false);
      expect(loaded.data).toEqual(data);
    }
  });

  it('returns corrupted status and preserves raw payload without throwing', () => {
    const storage = createMemoryStorage({
      [APP_CONFIG.storageKey]: '{not-valid-json',
    });
    const loaded = loadTrackerData(storage);
    expect(loaded.ok).toBe(false);
    if (!loaded.ok) {
      expect(loaded.reason).toBe('corrupted');
      expect(loaded.rawPayload).toBe('{not-valid-json');
    }
  });

  it('rejects unsupported schema versions and unknown habits', () => {
    const badVersion = validateImportPayload(JSON.stringify({ schemaVersion: 99 }));
    expect(badVersion.ok).toBe(false);

    const badHabit = createEmptyData();
    badHabit.entries.primary['2026-12-27'] = { unknownHabit: { completed: true } };
    const result = validateImportPayload(serializeBackup(badHabit));
    expect(result.ok).toBe(false);
  });

  it('auto-completes researchStats when a topic exists and strips stray fields on checkbox-only habits', () => {
    const raw = JSON.stringify({
      schemaVersion: 1,
      updatedAt: '2026-12-27T10:00:00.000Z',
      lastBackupAt: null,
      activeProfileId: 'partner',
      profiles: { primary: { name: 'Me' }, partner: { name: 'Her' } },
      entries: {
        primary: {
          '2026-12-27': {
            duolingo: { completed: true, topic: 'should-be-stripped' },
          },
        },
        partner: {
          '2026-12-27': {
            researchStats: { completed: false, topic: '  ANOVA  ' },
          },
        },
      },
    });

    const result = validateImportPayload(raw);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.entries.primary['2026-12-27'].duolingo).toEqual({
        completed: true,
      });
      expect(result.data.entries.partner['2026-12-27'].researchStats).toEqual({
        completed: true,
        topic: 'ANOVA',
      });
      expect(result.summary.topicCount).toBe(1);
    }
  });

  it('merges datasets without losing existing completions or topics', () => {
    const current = createEmptyData();
    current.entries.primary['2026-12-26'] = { duolingo: { completed: true } };
    current.entries.partner['2026-12-26'] = {
      researchStats: { completed: true, topic: 'p-values' },
    };

    const incoming = createEmptyData();
    incoming.entries.primary['2026-12-26'] = { leetcode: { completed: true } };
    incoming.entries.partner['2026-12-26'] = {
      researchStats: { completed: true },
    };
    incoming.entries.partner['2026-12-27'] = {
      researchStats: { completed: true, topic: 'Regression' },
    };

    const merged = mergeTrackerData(current, incoming, '2026-12-27T12:00:00.000Z');
    expect(merged.entries.primary['2026-12-26']).toEqual({
      duolingo: { completed: true },
      leetcode: { completed: true },
    });
    expect(merged.entries.partner['2026-12-26'].researchStats).toEqual({
      completed: true,
      topic: 'p-values',
    });
    expect(merged.entries.partner['2026-12-27'].researchStats).toEqual({
      completed: true,
      topic: 'Regression',
    });
  });
});

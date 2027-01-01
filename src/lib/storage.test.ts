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

describe('storage (v2 + lossless v1 migration)', () => {
  it('loads empty v2 data with default 4 habits per profile', () => {
    const storage = createMemoryStorage();
    const result = loadTrackerData(storage);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.recoveredFromEmpty).toBe(true);
      expect(result.data.schemaVersion).toBe(2);
      expect(result.data.profiles.primary.habits).toHaveLength(4);
      expect(result.data.profiles.partner.habits).toHaveLength(4);
      expect(PROFILE_CONFIGS.primary.defaultName).toBe('Me');
    }
  });

  it('auto-migrates legacy v1 storage including habitOverrides, entries, and topics', () => {
    const v1Payload = JSON.stringify({
      schemaVersion: 1,
      updatedAt: '2026-12-27T10:00:00.000Z',
      lastBackupAt: null,
      activeProfileId: 'partner',
      profiles: {
        primary: {
          name: 'Chirag',
          habitOverrides: {
            reading: { label: 'Evening Reading', description: '15 min before bed' },
          },
        },
        partner: { name: 'Maya' },
      },
      entries: {
        primary: { '2026-12-27': { reading: { completed: true } } },
        partner: {
          '2026-12-27': {
            researchStats: { completed: true, topic: 'Chi-square test' },
          },
        },
      },
    });

    const storage = createMemoryStorage({ [APP_CONFIG.storageKey]: v1Payload });
    const loaded = loadTrackerData(storage);
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.migratedFromV1).toBe(true);
      expect(loaded.data.schemaVersion).toBe(2);
      expect(loaded.data.profiles.primary.name).toBe('Chirag');
      expect(
        loaded.data.profiles.primary.habits.find((h) => h.id === 'reading')?.label,
      ).toBe('Evening Reading');
      expect(loaded.data.entries.partner['2026-12-27'].researchStats).toEqual({
        completed: true,
        topic: 'Chi-square test',
      });
    }
  });

  it('saves and reloads dynamic v2 habits including numeric targets and values', () => {
    const storage = createMemoryStorage();
    const data = createEmptyData('2027-01-01T10:00:00.000Z');
    data.profiles.primary.habits.push({
      id: 'steps',
      label: 'Steps',
      description: 'Walk daily',
      mode: 'target',
      target: 2000,
      step: 100,
      unit: 'steps',
      hasTopic: false,
    });
    data.entries.primary['2027-01-01'] = {
      steps: { completed: false, value: 1800 },
    };

    expect(saveTrackerData(data, storage).ok).toBe(true);
    const loaded = loadTrackerData(storage);
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.data.profiles.primary.habits).toHaveLength(5);
      expect(loaded.data.entries.primary['2027-01-01'].steps).toEqual({
        completed: false,
        value: 1800,
      });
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

  it('rejects unsupported schema versions', () => {
    const badVersion = validateImportPayload(JSON.stringify({ schemaVersion: 99 }));
    expect(badVersion.ok).toBe(false);
  });

  it('merges custom habits, partial numeric values, and notes without losing records', () => {
    const current = createEmptyData();
    current.entries.primary['2027-01-01'] = { duolingo: { completed: true } };
    current.entries.partner['2027-01-01'] = {
      researchStats: { completed: true, topic: 'p-values' },
    };

    const incoming = createEmptyData();
    incoming.profiles.primary.habits.push({
      id: 'steps',
      label: 'Steps',
      description: '',
      mode: 'target',
      target: 2000,
      step: 100,
      unit: 'steps',
      hasTopic: false,
    });
    incoming.entries.primary['2027-01-01'] = {
      steps: { completed: false, value: 1800 },
    };
    incoming.entries.partner['2027-01-01'] = {
      researchStats: { completed: true },
    };

    const merged = mergeTrackerData(current, incoming, '2027-01-01T12:00:00.000Z');
    expect(merged.profiles.primary.habits).toHaveLength(5);
    expect(merged.entries.primary['2027-01-01']).toEqual({
      duolingo: { completed: true },
      steps: { completed: false, value: 1800 },
    });
    expect(merged.entries.partner['2027-01-01'].researchStats).toEqual({
      completed: true,
      topic: 'p-values',
    });

    const summary = validateImportPayload(serializeBackup(merged));
    expect(summary.ok).toBe(true);
    if (summary.ok) {
      expect(summary.summary.habitCounts.primary).toBe(5);
      expect(summary.summary.topicCount).toBe(1);
    }
  });
});

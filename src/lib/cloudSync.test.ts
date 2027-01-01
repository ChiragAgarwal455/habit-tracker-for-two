import { describe, expect, it } from 'vitest';
import {
  buildEntryDocId,
  parseCloudEntryDocs,
  parseCloudMetaDoc,
} from './cloudSync';

describe('cloudSync pure helpers (v2 + v1 auto-migration)', () => {
  it('builds deterministic profile + date document IDs', () => {
    expect(buildEntryDocId('primary', '2026-12-27')).toBe('primary_2026-12-27');
    expect(buildEntryDocId('partner', '2027-01-01')).toBe('partner_2027-01-01');
  });

  it('auto-migrates legacy v1 cloud meta docs without habits[]', () => {
    const parsed = parseCloudMetaDoc({
      schemaVersion: 1,
      profiles: {
        primary: {
          name: 'Chirag',
          habitOverrides: { reading: { label: 'Night Reading' } },
        },
        partner: { name: 'Her' },
      },
    });
    expect(parsed.profiles.primary.name).toBe('Chirag');
    expect(parsed.profiles.primary.habits).toHaveLength(4);
    expect(
      parsed.profiles.primary.habits.find((h) => h.id === 'reading')?.label,
    ).toBe('Night Reading');
  });

  it('parses v2 cloud entry docs including partial numeric targets and custom notes', () => {
    const meta = parseCloudMetaDoc({
      schemaVersion: 2,
      profiles: {
        primary: {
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
        },
        partner: {
          name: 'Her',
          habits: [
            {
              id: 'researchStats',
              label: 'Research',
              description: '',
              mode: 'checkbox',
              hasTopic: true,
            },
          ],
        },
      },
    });

    const entries = parseCloudEntryDocs(
      [
        {
          id: 'primary_2027-01-01',
          data: {
            profileId: 'primary',
            dateKey: '2027-01-01',
            habits: {
              steps: { completed: false, value: 1800 },
            },
          },
        },
        {
          id: 'partner_2027-01-01',
          data: {
            profileId: 'partner',
            dateKey: '2027-01-01',
            habits: {
              researchStats: { completed: false, topic: '  Chi-square  ' },
            },
          },
        },
      ],
      meta.profiles,
    );

    expect(entries.primary['2027-01-01'].steps).toEqual({
      completed: false,
      value: 1800,
    });
    expect(entries.partner['2027-01-01'].researchStats).toEqual({
      completed: true,
      topic: 'Chi-square',
    });
  });
});

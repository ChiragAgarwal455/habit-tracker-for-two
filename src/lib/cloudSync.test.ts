import { describe, expect, it } from 'vitest';
import {
  buildEntryDocId,
  parseCloudEntryDocs,
  parseCloudMetaDoc,
} from './cloudSync';

describe('cloudSync pure helpers', () => {
  it('builds deterministic profile + date document IDs', () => {
    expect(buildEntryDocId('primary', '2026-12-27')).toBe('primary_2026-12-27');
    expect(buildEntryDocId('partner', '2027-01-01')).toBe('partner_2027-01-01');
  });

  it('parses cloud metadata safely with neutral fallbacks', () => {
    expect(parseCloudMetaDoc(undefined).profiles).toEqual({
      primary: { name: 'Me' },
      partner: { name: 'Her' },
    });

    const parsed = parseCloudMetaDoc({
      schemaVersion: 1,
      updatedAt: '2026-12-27T12:00:00.000Z',
      lastBackupAt: '2026-12-26T12:00:00.000Z',
      profiles: { primary: { name: '  Chirag ' }, partner: { name: '' } },
    });
    expect(parsed.profiles).toEqual({
      primary: { name: 'Chirag' },
      partner: { name: 'Her' },
    });
    expect(parsed.lastBackupAt).toBe('2026-12-26T12:00:00.000Z');
  });

  it('parses cloud entry docs strictly, auto-completing topic rows and skipping invalid records', () => {
    const entries = parseCloudEntryDocs([
      {
        id: 'primary_2026-12-27',
        data: {
          profileId: 'primary',
          dateKey: '2026-12-27',
          habits: {
            duolingo: { completed: true, topic: 'should-strip' },
            reading: { completed: false },
          },
        },
      },
      {
        id: 'partner_2026-12-27',
        data: {
          profileId: 'partner',
          dateKey: '2026-12-27',
          habits: {
            researchStats: { completed: false, topic: '  Chi-square  ' },
          },
        },
      },
      {
        id: 'bad_doc',
        data: {
          profileId: 'primary',
          dateKey: '2026-02-30',
          habits: { duolingo: { completed: true } },
        },
      },
    ]);

    expect(entries.primary['2026-12-27']).toEqual({
      duolingo: { completed: true },
    });
    expect(entries.partner['2026-12-27']).toEqual({
      researchStats: { completed: true, topic: 'Chi-square' },
    });
    expect(entries.primary['2026-02-30']).toBeUndefined();
  });
});

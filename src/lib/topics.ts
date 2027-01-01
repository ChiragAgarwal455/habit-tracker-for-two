import { formatDefaultHabitLabelFromId, getHabitById } from '../config/habits';
import type { ProfileId, TrackerDataV2 } from '../types/storage';
import { normalizeTopic } from './storage';

export interface NoteEntry {
  profileId: ProfileId;
  habitId: string;
  dateKey: string;
  topic: string;
  /** Optional numeric snapshot when the habit also tracks a target value. */
  value?: number;
  target?: number;
  unit?: string;
}

export type NoteFolderStatus = 'active' | 'topic-disabled' | 'archived' | 'orphaned';

export interface NoteFolder {
  profileId: ProfileId;
  habitId: string;
  label: string;
  status: NoteFolderStatus;
  /** Newest-first dated entries; duplicate text entries across dates are preserved. */
  entries: NoteEntry[];
}

/**
 * Builds persistent collapsible folders for a profile's Notes view.
 *
 * Guarantees zero lost text:
 * - Active habits with `hasTopic: true` always appear (even if empty).
 * - Habits whose `hasTopic` was later turned off still appear if they have saved text.
 * - Archived habits still appear if they have saved text.
 * - Even orphaned habit IDs (permanently removed from config) still appear with their
 *   last remembered label from `profileMeta.habitLabels`.
 */
export function getNoteFolders(data: TrackerDataV2, profileId: ProfileId): NoteFolder[] {
  const profileMeta = data.profiles[profileId];
  const profileEntries = data.entries[profileId];

  // Collect all saved non-empty notes grouped by habitId.
  const entriesByHabit = new Map<string, NoteEntry[]>();
  for (const [dateKey, day] of Object.entries(profileEntries)) {
    for (const [habitId, state] of Object.entries(day)) {
      const topic = normalizeTopic(state?.topic);
      if (topic === null) continue;
      const habit = getHabitById(profileMeta, habitId);
      const list = entriesByHabit.get(habitId) ?? [];
      list.push({
        profileId,
        habitId,
        dateKey,
        topic,
        ...(habit?.mode === 'target' && typeof state.value === 'number'
          ? {
              value: state.value,
              target: habit.target,
              ...(habit.unit ? { unit: habit.unit } : {}),
            }
          : {}),
      });
      entriesByHabit.set(habitId, list);
    }
  }

  for (const list of entriesByHabit.values()) {
    list.sort((a, b) => (a.dateKey < b.dateKey ? 1 : a.dateKey > b.dateKey ? -1 : 0));
  }

  const activeFolders: NoteFolder[] = [];
  const inactiveFolders: NoteFolder[] = [];
  const seenHabitIds = new Set<string>();

  for (const habit of profileMeta.habits) {
    seenHabitIds.add(habit.id);
    const entries = entriesByHabit.get(habit.id) ?? [];

    if (!habit.archived && habit.hasTopic) {
      activeFolders.push({
        profileId,
        habitId: habit.id,
        label: habit.label,
        status: 'active',
        entries,
      });
    } else if (entries.length > 0) {
      inactiveFolders.push({
        profileId,
        habitId: habit.id,
        label: habit.label,
        status: habit.archived ? 'archived' : 'topic-disabled',
        entries,
      });
    }
  }

  // Catch any orphaned habit IDs that still have historical saved text.
  for (const [habitId, entries] of entriesByHabit.entries()) {
    if (seenHabitIds.has(habitId) || entries.length === 0) continue;
    const rememberedLabel =
      profileMeta.habitLabels?.[habitId] ?? formatDefaultHabitLabelFromId(habitId);
    inactiveFolders.push({
      profileId,
      habitId,
      label: rememberedLabel,
      status: 'orphaned',
      entries,
    });
  }

  return [...activeFolders, ...inactiveFolders];
}

export function countAllNotesForProfile(data: TrackerDataV2, profileId: ProfileId): number {
  return getNoteFolders(data, profileId).reduce(
    (sum, folder) => sum + folder.entries.length,
    0,
  );
}

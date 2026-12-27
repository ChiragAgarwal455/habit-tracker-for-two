import { getTopicHabitRef } from '../config/habits';
import type { TrackerDataV1 } from '../types/storage';
import { normalizeTopic } from './storage';

export interface TopicEntry {
  dateKey: string;
  topic: string;
}

/**
 * Derives the Topics Studied list purely from user-entered daily records.
 * Sorted newest-first; duplicate topics on different dates are always preserved.
 */
export function getTopicsStudied(data: TrackerDataV1): TopicEntry[] {
  const { profileId, habitId } = getTopicHabitRef();
  const profileEntries = data.entries[profileId];

  const list: TopicEntry[] = [];
  for (const [dateKey, day] of Object.entries(profileEntries)) {
    const topic = normalizeTopic(day[habitId]?.topic);
    if (topic !== null) {
      list.push({ dateKey, topic });
    }
  }

  // 'YYYY-MM-DD' sorts chronologically via lexicographical comparison.
  list.sort((a, b) => (a.dateKey < b.dateKey ? 1 : a.dateKey > b.dateKey ? -1 : 0));
  return list;
}

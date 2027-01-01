import type { HabitConfig, ProfileAccent, ProfileId, ProfileMeta } from '../types/storage';

export interface ProfileDefaults {
  id: ProfileId;
  defaultName: string;
  accent: ProfileAccent;
}

export const APP_CONFIG = {
  title: 'Habit Tracker for Two',
  /** Kept identical so existing browsers load v1 data and auto-migrate seamlessly to v2. */
  storageKey: 'habit-tracker:v1',
  schemaVersion: 2 as const,
  exerciseGoalMinutes: 30,
  maxHabitsPerProfile: 15,
} as const;

export const PROFILE_IDS: readonly ProfileId[] = ['primary', 'partner'] as const;

export const PROFILE_DEFAULTS: Readonly<Record<ProfileId, ProfileDefaults>> = {
  primary: {
    id: 'primary',
    defaultName: 'Me',
    accent: 'sage',
  },
  partner: {
    id: 'partner',
    defaultName: 'Her',
    accent: 'clay',
  },
} as const;

/** Backwards-friendly alias used by components that read profile accent/defaultName. */
export const PROFILE_CONFIGS = PROFILE_DEFAULTS;

const DEFAULT_PRIMARY_HABITS: readonly HabitConfig[] = [
  {
    id: 'duolingo',
    label: 'Duolingo',
    description: 'Done for the day',
    mode: 'checkbox',
    hasTopic: false,
  },
  {
    id: 'leetcode',
    label: 'LeetCode',
    description: 'At least one solution submitted',
    mode: 'checkbox',
    hasTopic: false,
  },
  {
    id: 'reading',
    label: 'Reading',
    description: 'At least one page before bed',
    mode: 'checkbox',
    hasTopic: false,
  },
  {
    id: 'journaling',
    label: 'Journaling',
    description: 'Journaled today',
    mode: 'checkbox',
    hasTopic: false,
  },
];

const DEFAULT_PARTNER_HABITS: readonly HabitConfig[] = [
  {
    id: 'exercise',
    label: 'Exercise',
    description: `At least ${APP_CONFIG.exerciseGoalMinutes} minutes`,
    mode: 'checkbox',
    hasTopic: false,
  },
  {
    id: 'eatingHealthy',
    label: 'Eating healthy',
    description: 'Ate well today',
    mode: 'checkbox',
    hasTopic: false,
  },
  {
    id: 'entranceMcqs',
    label: 'Entrance-exam MCQs',
    description: 'Practiced MCQs today',
    mode: 'checkbox',
    hasTopic: false,
  },
  {
    id: 'researchStats',
    label: 'Research and statistics study',
    description: 'Studied today',
    mode: 'checkbox',
    hasTopic: true,
    topicLabel: 'Topic studied',
    topicPlaceholder: 'Single topic studied (optional)',
  },
];

/** Returns a fresh cloned list of the classic default 4 habits for a profile. */
export function createDefaultHabits(profileId: ProfileId): HabitConfig[] {
  const source = profileId === 'primary' ? DEFAULT_PRIMARY_HABITS : DEFAULT_PARTNER_HABITS;
  return source.map((habit) => ({ ...habit }));
}

export function getActiveHabits(meta: ProfileMeta): HabitConfig[] {
  return meta.habits.filter((h) => !h.archived);
}

export function getArchivedHabits(meta: ProfileMeta): HabitConfig[] {
  return meta.habits.filter((h) => Boolean(h.archived));
}

export function getHabitById(meta: ProfileMeta, habitId: string): HabitConfig | undefined {
  return meta.habits.find((h) => h.id === habitId);
}

export function isTopicHabitForMeta(meta: ProfileMeta, habitId: string): boolean {
  return Boolean(meta.habits.find((h) => h.id === habitId)?.hasTopic);
}

export function generateHabitId(label: string, existingIds: Set<string>): string {
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28) || 'habit';

  if (!existingIds.has(slug)) {
    return slug;
  }

  let counter = 2;
  while (existingIds.has(`${slug}-${counter}`)) {
    counter++;
  }
  return `${slug}-${counter}`;
}

export function formatDefaultHabitLabelFromId(habitId: string): string {
  return habitId
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

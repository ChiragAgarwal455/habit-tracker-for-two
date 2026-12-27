import type { ProfileAccent, ProfileId, ProfileMeta } from '../types/storage';

export interface HabitDefinition {
  id: string;
  label: string;
  description: string;
  /** When true, renders one free-text topic input alongside the completion checkbox. */
  hasTopic: boolean;
  topicLabel?: string;
  topicPlaceholder?: string;
}

export interface ProfileConfig {
  id: ProfileId;
  defaultName: string;
  accent: ProfileAccent;
  habits: readonly [
    HabitDefinition,
    HabitDefinition,
    HabitDefinition,
    HabitDefinition,
  ];
}

export const APP_CONFIG = {
  title: 'Habit Tracker for Two',
  storageKey: 'habit-tracker:v1',
  schemaVersion: 1 as const,
  exerciseGoalMinutes: 30,
} as const;

export const PROFILE_IDS: readonly ProfileId[] = ['primary', 'partner'] as const;

/**
 * Single source of truth for both profiles and their four daily habits.
 * Do not place predefined, suggested, or sample study topics here.
 */
export const PROFILE_CONFIGS: Readonly<Record<ProfileId, ProfileConfig>> = {
  primary: {
    id: 'primary',
    defaultName: 'Me',
    accent: 'sage',
    habits: [
      {
        id: 'duolingo',
        label: 'Duolingo',
        description: 'Done for the day',
        hasTopic: false,
      },
      {
        id: 'leetcode',
        label: 'LeetCode',
        description: 'At least one solution submitted',
        hasTopic: false,
      },
      {
        id: 'reading',
        label: 'Reading',
        description: 'At least one page before bed',
        hasTopic: false,
      },
      {
        id: 'journaling',
        label: 'Journaling',
        description: 'Journaled today',
        hasTopic: false,
      },
    ],
  },
  partner: {
    id: 'partner',
    defaultName: 'Her',
    accent: 'clay',
    habits: [
      {
        id: 'exercise',
        label: 'Exercise',
        description: `At least ${APP_CONFIG.exerciseGoalMinutes} minutes`,
        hasTopic: false,
      },
      {
        id: 'eatingHealthy',
        label: 'Eating healthy',
        description: 'Ate well today',
        hasTopic: false,
      },
      {
        id: 'entranceMcqs',
        label: 'Entrance-exam MCQs',
        description: 'Practiced MCQs today',
        hasTopic: false,
      },
      {
        id: 'researchStats',
        label: 'Research and statistics study',
        description: 'Studied today',
        hasTopic: true,
        topicLabel: 'Topic studied',
        topicPlaceholder: 'Single topic studied (optional)',
      },
    ],
  },
} as const;

export interface TopicHabitRef {
  profileId: ProfileId;
  habitId: string;
}

export function getTopicHabitRef(): TopicHabitRef {
  for (const profileId of PROFILE_IDS) {
    const habit = PROFILE_CONFIGS[profileId].habits.find((h) => h.hasTopic);
    if (habit) {
      return { profileId, habitId: habit.id };
    }
  }
  throw new Error('No topic-enabled habit found in PROFILE_CONFIGS');
}

export function getValidHabitIds(profileId: ProfileId): Set<string> {
  return new Set(PROFILE_CONFIGS[profileId].habits.map((h) => h.id));
}

export function isTopicHabit(profileId: ProfileId, habitId: string): boolean {
  return PROFILE_CONFIGS[profileId].habits.some(
    (h) => h.id === habitId && h.hasTopic,
  );
}

/**
 * Returns the 4 habits for a profile with any user-customized label/description
 * overrides applied, preserving stable habit IDs so history/streaks stay intact.
 */
export function resolveProfileHabits(
  profileId: ProfileId,
  meta?: ProfileMeta,
): HabitDefinition[] {
  const overrides = meta?.habitOverrides;
  return PROFILE_CONFIGS[profileId].habits.map((habit) => {
    const custom = overrides?.[habit.id];
    if (!custom) return habit;
    const label = custom.label?.trim();
    const description = custom.description?.trim();
    return {
      ...habit,
      label: label ? label : habit.label,
      description: description !== undefined && description.length > 0 ? description : habit.description,
    };
  });
}

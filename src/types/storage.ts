export type ProfileId = 'primary' | 'partner';

export type ProfileAccent = 'sage' | 'clay';

export interface DailyHabitState {
  completed: boolean;
  /** Optional free-text topic stored only for habits configured with `hasTopic: true`. */
  topic?: string | null;
}

/** Map of habitId -> DailyHabitState for a single local calendar date. */
export type DayEntryMap = Record<string, DailyHabitState>;

/** Map of local date key ('YYYY-MM-DD') -> DayEntryMap. */
export type ProfileEntriesMap = Record<string, DayEntryMap>;

export interface HabitOverride {
  label?: string;
  description?: string;
}

export interface ProfileMeta {
  name: string;
  /** Optional custom labels/descriptions keyed by stable habitId (preserves all history). */
  habitOverrides?: Record<string, HabitOverride>;
}

export interface TrackerDataV1 {
  schemaVersion: 1;
  updatedAt: string;
  lastBackupAt: string | null;
  activeProfileId: ProfileId;
  profiles: Record<ProfileId, ProfileMeta>;
  entries: Record<ProfileId, ProfileEntriesMap>;
}

export interface LoadStorageSuccess {
  ok: true;
  data: TrackerDataV1;
  recoveredFromEmpty: boolean;
}

export interface LoadStorageError {
  ok: false;
  reason: 'corrupted' | 'unsupported-version' | 'storage-unavailable';
  message: string;
  rawPayload?: string;
  fallbackData: TrackerDataV1;
}

export type LoadStorageResult = LoadStorageSuccess | LoadStorageError;

export interface SaveStorageResult {
  ok: boolean;
  error?: string;
}

export interface ImportSummary {
  profileNames: Record<ProfileId, string>;
  totalDates: Record<ProfileId, number>;
  topicCount: number;
  exportedAt: string;
}

export type ImportValidationResult =
  | { ok: true; data: TrackerDataV1; summary: ImportSummary }
  | { ok: false; error: string };

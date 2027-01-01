export type ProfileId = 'primary' | 'partner';

export type ProfileAccent = 'sage' | 'clay';

export type HabitMode = 'checkbox' | 'target';

export interface HabitConfig {
  id: string;
  label: string;
  description: string;
  /** 'checkbox' = yes/no; 'target' = measurable slider + numeric input. */
  mode: HabitMode;
  /** Numeric target settings (used when mode === 'target'). */
  target?: number;
  unit?: string;
  step?: number;
  /** Composable optional free-text topic/note field (works with either mode). */
  hasTopic: boolean;
  topicLabel?: string;
  topicPlaceholder?: string;
  /** When true, hidden from Today and active counts while keeping all history & Notes intact. */
  archived?: boolean;
}

export interface DailyHabitState {
  /** True when checked (checkbox mode) or value >= target (target mode). */
  completed: boolean;
  /** Numeric progress stored for mode === 'target' (allows partial values & exceeding target). */
  value?: number | null;
  /** Optional single free-text entry per date stored when hasTopic === true (or preserved historically). */
  topic?: string | null;
}

/** Map of habitId -> DailyHabitState for a single local calendar date. */
export type DayEntryMap = Record<string, DailyHabitState>;

/** Map of local date key ('YYYY-MM-DD') -> DayEntryMap. */
export type ProfileEntriesMap = Record<string, DayEntryMap>;

/** Legacy v1 override shape kept strictly for automatic v1 -> v2 migration. */
export interface HabitOverride {
  label?: string;
  description?: string;
}

export interface ProfileMeta {
  name: string;
  /** Full dynamic habit list for this profile (stable IDs preserve history & Notes). */
  habits: HabitConfig[];
  /** Remembers the last known label for removed/orphaned habit IDs so Notes folders stay readable. */
  habitLabels?: Record<string, string>;
}

export interface TrackerDataV2 {
  schemaVersion: 2;
  updatedAt: string;
  lastBackupAt: string | null;
  activeProfileId: ProfileId;
  profiles: Record<ProfileId, ProfileMeta>;
  entries: Record<ProfileId, ProfileEntriesMap>;
}

export interface TrackerDataV1 {
  schemaVersion: 1;
  updatedAt: string;
  lastBackupAt: string | null;
  activeProfileId: ProfileId;
  profiles: Record<
    ProfileId,
    {
      name: string;
      habitOverrides?: Record<string, HabitOverride>;
    }
  >;
  entries: Record<ProfileId, ProfileEntriesMap>;
}

export type TrackerData = TrackerDataV2;

export interface LoadStorageSuccess {
  ok: true;
  data: TrackerDataV2;
  recoveredFromEmpty: boolean;
  migratedFromV1: boolean;
}

export interface LoadStorageError {
  ok: false;
  reason: 'corrupted' | 'unsupported-version' | 'storage-unavailable';
  message: string;
  rawPayload?: string;
  fallbackData: TrackerDataV2;
}

export type LoadStorageResult = LoadStorageSuccess | LoadStorageError;

export interface SaveStorageResult {
  ok: boolean;
  error?: string;
}

export interface ImportSummary {
  profileNames: Record<ProfileId, string>;
  habitCounts: Record<ProfileId, number>;
  totalDates: Record<ProfileId, number>;
  topicCount: number;
  exportedAt: string;
  migratedFromV1: boolean;
}

export type ImportValidationResult =
  | { ok: true; data: TrackerDataV2; summary: ImportSummary }
  | { ok: false; error: string };

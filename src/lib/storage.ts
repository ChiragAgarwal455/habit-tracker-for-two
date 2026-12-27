import {
  APP_CONFIG,
  PROFILE_CONFIGS,
  PROFILE_IDS,
  getTopicHabitRef,
  getValidHabitIds,
  isTopicHabit,
} from '../config/habits';
import type {
  DailyHabitState,
  DayEntryMap,
  HabitOverride,
  ImportSummary,
  ImportValidationResult,
  LoadStorageResult,
  ProfileEntriesMap,
  ProfileId,
  ProfileMeta,
  SaveStorageResult,
  TrackerDataV1,
} from '../types/storage';
import { isValidDateKey } from './dates';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function normalizeTopic(topic: unknown): string | null {
  if (typeof topic !== 'string') {
    return null;
  }
  const trimmed = topic.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function createEmptyData(nowIso: string = new Date().toISOString()): TrackerDataV1 {
  return {
    schemaVersion: APP_CONFIG.schemaVersion,
    updatedAt: nowIso,
    lastBackupAt: null,
    activeProfileId: 'primary',
    profiles: {
      primary: { name: PROFILE_CONFIGS.primary.defaultName },
      partner: { name: PROFILE_CONFIGS.partner.defaultName },
    },
    entries: {
      primary: {},
      partner: {},
    },
  };
}

function getSafeStorage(explicit?: Storage): Storage | null {
  if (explicit) {
    return explicit;
  }
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function sanitizeDayEntries(
  profileId: ProfileId,
  rawDay: unknown,
): { ok: true; day: DayEntryMap } | { ok: false; error: string } {
  if (!isRecord(rawDay)) {
    return { ok: false, error: 'Invalid day entry object in backup data.' };
  }

  const validHabitIds = getValidHabitIds(profileId);
  const cleaned: DayEntryMap = {};

  for (const [habitId, rawState] of Object.entries(rawDay)) {
    if (!validHabitIds.has(habitId)) {
      return { ok: false, error: `Unknown habit id "${habitId}" for profile "${profileId}".` };
    }
    if (!isRecord(rawState) || typeof rawState.completed !== 'boolean') {
      return { ok: false, error: `Invalid habit state for "${habitId}".` };
    }

    if (isTopicHabit(profileId, habitId)) {
      if (
        rawState.topic !== undefined &&
        rawState.topic !== null &&
        typeof rawState.topic !== 'string'
      ) {
        return { ok: false, error: `Invalid topic value for "${habitId}".` };
      }
      const topic = normalizeTopic(rawState.topic);
      const state: DailyHabitState = {
        // Entering a non-empty topic always counts as completed.
        completed: rawState.completed || topic !== null,
        ...(topic !== null ? { topic } : {}),
      };
      if (state.completed || topic !== null) {
        cleaned[habitId] = state;
      }
    } else if (rawState.completed) {
      // Strictly strip any stray non-boolean fields on checkbox-only habits.
      cleaned[habitId] = { completed: true };
    }
  }

  return { ok: true, day: cleaned };
}

function sanitizeProfileEntries(
  profileId: ProfileId,
  rawEntries: unknown,
): { ok: true; entries: ProfileEntriesMap } | { ok: false; error: string } {
  if (!isRecord(rawEntries)) {
    return { ok: false, error: `Invalid entries map for profile "${profileId}".` };
  }

  const cleaned: ProfileEntriesMap = {};
  for (const [dateKey, rawDay] of Object.entries(rawEntries)) {
    if (!isValidDateKey(dateKey)) {
      return { ok: false, error: `Invalid date key "${dateKey}" in backup data.` };
    }
    const dayResult = sanitizeDayEntries(profileId, rawDay);
    if (!dayResult.ok) {
      return dayResult;
    }
    if (Object.keys(dayResult.day).length > 0) {
      cleaned[dateKey] = dayResult.day;
    }
  }

  return { ok: true, entries: cleaned };
}

function sanitizeProfileName(raw: unknown, fallback: string): string {
  if (!isRecord(raw) || typeof raw.name !== 'string') {
    return fallback;
  }
  const trimmed = raw.name.trim();
  return trimmed.length > 0 ? trimmed.slice(0, 40) : fallback;
}

function sanitizeHabitOverrides(
  profileId: ProfileId,
  raw: unknown,
): Record<string, HabitOverride> | undefined {
  if (!isRecord(raw)) return undefined;
  const validIds = getValidHabitIds(profileId);
  const cleaned: Record<string, HabitOverride> = {};

  for (const [habitId, value] of Object.entries(raw)) {
    if (!validIds.has(habitId) || !isRecord(value)) continue;
    const label =
      typeof value.label === 'string' && value.label.trim().length > 0
        ? value.label.trim().slice(0, 60)
        : undefined;
    const description =
      typeof value.description === 'string' && value.description.trim().length > 0
        ? value.description.trim().slice(0, 100)
        : undefined;
    if (label || description) {
      cleaned[habitId] = {
        ...(label ? { label } : {}),
        ...(description ? { description } : {}),
      };
    }
  }

  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

function sanitizeProfileMeta(profileId: ProfileId, raw: unknown, fallback: string): ProfileMeta {
  const name = sanitizeProfileName(raw, fallback);
  const habitOverrides = isRecord(raw)
    ? sanitizeHabitOverrides(profileId, raw.habitOverrides)
    : undefined;
  return {
    name,
    ...(habitOverrides ? { habitOverrides } : {}),
  };
}

export function buildImportSummary(data: TrackerDataV1): ImportSummary {
  const { profileId, habitId } = getTopicHabitRef();
  const topicCount = Object.values(data.entries[profileId]).filter(
    (day) => normalizeTopic(day[habitId]?.topic) !== null,
  ).length;

  return {
    profileNames: {
      primary: data.profiles.primary.name,
      partner: data.profiles.partner.name,
    },
    totalDates: {
      primary: Object.keys(data.entries.primary).length,
      partner: Object.keys(data.entries.partner).length,
    },
    topicCount,
    exportedAt: data.updatedAt,
  };
}

export function validateImportPayload(rawJson: string): ImportValidationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'File is not valid JSON.' };
  }

  if (!isRecord(parsed)) {
    return { ok: false, error: 'Backup file must contain a JSON object.' };
  }

  if (parsed.schemaVersion !== APP_CONFIG.schemaVersion) {
    return {
      ok: false,
      error: `Unsupported backup schema version: ${String(parsed.schemaVersion)}.`,
    };
  }

  if (!isRecord(parsed.profiles) || !isRecord(parsed.entries)) {
    return { ok: false, error: 'Backup file is missing required profiles or entries.' };
  }

  const primaryEntries = sanitizeProfileEntries('primary', parsed.entries.primary);
  if (!primaryEntries.ok) {
    return primaryEntries;
  }
  const partnerEntries = sanitizeProfileEntries('partner', parsed.entries.partner);
  if (!partnerEntries.ok) {
    return partnerEntries;
  }

  const activeProfileId: ProfileId =
    parsed.activeProfileId === 'partner' ? 'partner' : 'primary';

  const data: TrackerDataV1 = {
    schemaVersion: APP_CONFIG.schemaVersion,
    updatedAt:
      typeof parsed.updatedAt === 'string' && !Number.isNaN(Date.parse(parsed.updatedAt))
        ? parsed.updatedAt
        : new Date().toISOString(),
    lastBackupAt:
      typeof parsed.lastBackupAt === 'string' &&
      !Number.isNaN(Date.parse(parsed.lastBackupAt))
        ? parsed.lastBackupAt
        : null,
    activeProfileId,
    profiles: {
      primary: sanitizeProfileMeta(
        'primary',
        parsed.profiles.primary,
        PROFILE_CONFIGS.primary.defaultName,
      ),
      partner: sanitizeProfileMeta(
        'partner',
        parsed.profiles.partner,
        PROFILE_CONFIGS.partner.defaultName,
      ),
    },
    entries: {
      primary: primaryEntries.entries,
      partner: partnerEntries.entries,
    },
  };

  return {
    ok: true,
    data,
    summary: buildImportSummary(data),
  };
}

export function loadTrackerData(storageArg?: Storage): LoadStorageResult {
  const storage = getSafeStorage(storageArg);
  if (!storage) {
    return {
      ok: false,
      reason: 'storage-unavailable',
      message: 'Browser storage is unavailable. Changes will only last for this session.',
      fallbackData: createEmptyData(),
    };
  }

  let raw: string | null = null;
  try {
    raw = storage.getItem(APP_CONFIG.storageKey);
  } catch {
    return {
      ok: false,
      reason: 'storage-unavailable',
      message: 'Could not read browser storage. Changes will only last for this session.',
      fallbackData: createEmptyData(),
    };
  }

  if (raw === null || raw.trim() === '') {
    return {
      ok: true,
      data: createEmptyData(),
      recoveredFromEmpty: true,
    };
  }

  const validation = validateImportPayload(raw);
  if (!validation.ok) {
    const isVersionIssue = validation.error.startsWith('Unsupported backup schema version');
    return {
      ok: false,
      reason: isVersionIssue ? 'unsupported-version' : 'corrupted',
      message: validation.error,
      rawPayload: raw,
      fallbackData: createEmptyData(),
    };
  }

  return {
    ok: true,
    data: validation.data,
    recoveredFromEmpty: false,
  };
}

export function saveTrackerData(
  data: TrackerDataV1,
  storageArg?: Storage,
): SaveStorageResult {
  const storage = getSafeStorage(storageArg);
  if (!storage) {
    return {
      ok: false,
      error: 'Browser storage is unavailable. Export a backup to avoid losing entries.',
    };
  }

  try {
    storage.setItem(APP_CONFIG.storageKey, JSON.stringify(data));
    return { ok: true };
  } catch (err) {
    const isQuota =
      err instanceof DOMException &&
      (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED');
    return {
      ok: false,
      error: isQuota
        ? 'Browser storage is full. Please export a backup before continuing.'
        : 'Could not save to browser storage. Please export a backup.',
    };
  }
}

export function serializeBackup(data: TrackerDataV1): string {
  return JSON.stringify(data, null, 2);
}

/**
 * Merges an imported dataset into the current dataset.
 * - Preserves existing profile names when incoming matches defaults.
 * - Combines dates for both profiles; when a date exists in both, incoming
 *   habit completions are merged cleanly (OR'ed), and a non-empty existing topic
 *   is kept if incoming has no topic for that date (otherwise incoming wins).
 */
export function mergeTrackerData(
  current: TrackerDataV1,
  incoming: TrackerDataV1,
  nowIso: string = new Date().toISOString(),
): TrackerDataV1 {
  const mergedEntries: Record<ProfileId, ProfileEntriesMap> = {
    primary: {},
    partner: {},
  };

  for (const profileId of PROFILE_IDS) {
    const allDates = new Set([
      ...Object.keys(current.entries[profileId]),
      ...Object.keys(incoming.entries[profileId]),
    ]);

    for (const dateKey of allDates) {
      const curDay = current.entries[profileId][dateKey] ?? {};
      const incDay = incoming.entries[profileId][dateKey] ?? {};
      const habitIds = new Set([...Object.keys(curDay), ...Object.keys(incDay)]);
      const nextDay: DayEntryMap = {};

      for (const habitId of habitIds) {
        const curState = curDay[habitId];
        const incState = incDay[habitId];
        if (isTopicHabit(profileId, habitId)) {
          const curTopic = normalizeTopic(curState?.topic);
          const incTopic = normalizeTopic(incState?.topic);
          const topic = incTopic ?? curTopic;
          const completed = Boolean(curState?.completed || incState?.completed || topic);
          if (completed || topic !== null) {
            nextDay[habitId] = {
              completed,
              ...(topic !== null ? { topic } : {}),
            };
          }
        } else if (curState?.completed || incState?.completed) {
          nextDay[habitId] = { completed: true };
        }
      }

      if (Object.keys(nextDay).length > 0) {
        mergedEntries[profileId][dateKey] = nextDay;
      }
    }
  }

  return {
    schemaVersion: APP_CONFIG.schemaVersion,
    updatedAt: nowIso,
    lastBackupAt: current.lastBackupAt ?? incoming.lastBackupAt,
    activeProfileId: current.activeProfileId,
    profiles: {
      primary: {
        name: incoming.profiles.primary.name || current.profiles.primary.name,
        ...(incoming.profiles.primary.habitOverrides ?? current.profiles.primary.habitOverrides
          ? {
              habitOverrides:
                incoming.profiles.primary.habitOverrides ??
                current.profiles.primary.habitOverrides,
            }
          : {}),
      },
      partner: {
        name: incoming.profiles.partner.name || current.profiles.partner.name,
        ...(incoming.profiles.partner.habitOverrides ?? current.profiles.partner.habitOverrides
          ? {
              habitOverrides:
                incoming.profiles.partner.habitOverrides ??
                current.profiles.partner.habitOverrides,
            }
          : {}),
      },
    },
    entries: mergedEntries,
  };
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      const already = await navigator.storage.persisted();
      if (already) return true;
      return await navigator.storage.persist();
    }
  } catch {
    // Non-fatal; JSON export/import remains the primary safeguard.
  }
  return false;
}

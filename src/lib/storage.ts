import {
  APP_CONFIG,
  PROFILE_CONFIGS,
  PROFILE_IDS,
  createDefaultHabits,
  getHabitById,
} from '../config/habits';
import type {
  DailyHabitState,
  DayEntryMap,
  HabitConfig,
  HabitMode,
  ImportSummary,
  ImportValidationResult,
  LoadStorageResult,
  ProfileEntriesMap,
  ProfileId,
  ProfileMeta,
  SaveStorageResult,
  TrackerDataV2,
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

export function normalizeNumericValue(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return null;
  }
  return Math.round(value * 100) / 100;
}

export function createEmptyData(nowIso: string = new Date().toISOString()): TrackerDataV2 {
  return {
    schemaVersion: APP_CONFIG.schemaVersion,
    updatedAt: nowIso,
    lastBackupAt: null,
    activeProfileId: 'primary',
    profiles: {
      primary: {
        name: PROFILE_CONFIGS.primary.defaultName,
        habits: createDefaultHabits('primary'),
      },
      partner: {
        name: PROFILE_CONFIGS.partner.defaultName,
        habits: createDefaultHabits('partner'),
      },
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

export function sanitizeHabitConfig(raw: unknown): HabitConfig | null {
  if (!isRecord(raw)) return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const label = typeof raw.label === 'string' ? raw.label.trim().slice(0, 60) : '';
  if (!id || !label) return null;

  const description =
    typeof raw.description === 'string' ? raw.description.trim().slice(0, 100) : '';
  const mode: HabitMode = raw.mode === 'target' ? 'target' : 'checkbox';
  const hasTopic = Boolean(raw.hasTopic);
  const archived = raw.archived === true ? true : undefined;

  const topicLabel =
    typeof raw.topicLabel === 'string' && raw.topicLabel.trim().length > 0
      ? raw.topicLabel.trim().slice(0, 40)
      : undefined;
  const topicPlaceholder =
    typeof raw.topicPlaceholder === 'string' && raw.topicPlaceholder.trim().length > 0
      ? raw.topicPlaceholder.trim().slice(0, 80)
      : undefined;

  if (mode === 'target') {
    const rawTarget = Number(raw.target);
    const target = Number.isFinite(rawTarget) && rawTarget > 0 ? rawTarget : 1;
    const rawStep = Number(raw.step);
    const step = Number.isFinite(rawStep) && rawStep > 0 ? rawStep : 1;
    const unit =
      typeof raw.unit === 'string' && raw.unit.trim().length > 0
        ? raw.unit.trim().slice(0, 20)
        : undefined;

    return {
      id,
      label,
      description,
      mode: 'target',
      target,
      step,
      ...(unit ? { unit } : {}),
      hasTopic,
      ...(topicLabel ? { topicLabel } : {}),
      ...(topicPlaceholder ? { topicPlaceholder } : {}),
      ...(archived ? { archived: true } : {}),
    };
  }

  return {
    id,
    label,
    description,
    mode: 'checkbox',
    hasTopic,
    ...(topicLabel ? { topicLabel } : {}),
    ...(topicPlaceholder ? { topicPlaceholder } : {}),
    ...(archived ? { archived: true } : {}),
  };
}

function sanitizeHabitLabels(raw: unknown): Record<string, string> | undefined {
  if (!isRecord(raw)) return undefined;
  const out: Record<string, string> = {};
  for (const [id, label] of Object.entries(raw)) {
    if (typeof label === 'string' && label.trim().length > 0) {
      out[id] = label.trim().slice(0, 60);
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function sanitizeProfileName(raw: unknown, fallback: string): string {
  if (!isRecord(raw) || typeof raw.name !== 'string') {
    return fallback;
  }
  const trimmed = raw.name.trim();
  return trimmed.length > 0 ? trimmed.slice(0, 40) : fallback;
}

/** Converts legacy v1 profile metadata (default 4 + optional habitOverrides) into v2 habits[]. */
export function migrateV1ProfileMeta(profileId: ProfileId, raw: unknown): ProfileMeta {
  const name = sanitizeProfileName(raw, PROFILE_CONFIGS[profileId].defaultName);
  const overrides = isRecord(raw) && isRecord(raw.habitOverrides) ? raw.habitOverrides : undefined;
  const defaults = createDefaultHabits(profileId);

  const habits: HabitConfig[] = defaults.map((habit) => {
    const ov = overrides && isRecord(overrides[habit.id]) ? overrides[habit.id] : undefined;
    if (!ov) return habit;
    const ovRecord = ov as Record<string, unknown>;
    const customLabel =
      typeof ovRecord.label === 'string' && ovRecord.label.trim().length > 0
        ? ovRecord.label.trim().slice(0, 60)
        : undefined;
    const customDesc =
      typeof ovRecord.description === 'string' && ovRecord.description.trim().length > 0
        ? ovRecord.description.trim().slice(0, 100)
        : undefined;
    return {
      ...habit,
      ...(customLabel ? { label: customLabel } : {}),
      ...(customDesc ? { description: customDesc } : {}),
    };
  });

  return { name, habits };
}

function sanitizeV2ProfileMeta(profileId: ProfileId, raw: unknown): ProfileMeta {
  const name = sanitizeProfileName(raw, PROFILE_CONFIGS[profileId].defaultName);
  if (!isRecord(raw) || !Array.isArray(raw.habits)) {
    return migrateV1ProfileMeta(profileId, raw);
  }

  const seenIds = new Set<string>();
  const habits: HabitConfig[] = [];
  for (const item of raw.habits) {
    const sanitized = sanitizeHabitConfig(item);
    if (!sanitized || seenIds.has(sanitized.id)) continue;
    seenIds.add(sanitized.id);
    habits.push(sanitized);
  }

  const habitLabels = sanitizeHabitLabels(raw.habitLabels);
  return {
    name,
    habits,
    ...(habitLabels ? { habitLabels } : {}),
  };
}

function sanitizeDayEntries(
  profileMeta: ProfileMeta,
  rawDay: unknown,
): { ok: true; day: DayEntryMap } | { ok: false; error: string } {
  if (!isRecord(rawDay)) {
    return { ok: false, error: 'Invalid day entry object in backup data.' };
  }

  const cleaned: DayEntryMap = {};
  for (const [habitId, rawState] of Object.entries(rawDay)) {
    if (!isRecord(rawState) || typeof rawState.completed !== 'boolean') {
      return { ok: false, error: `Invalid habit state for "${habitId}".` };
    }

    const habit = getHabitById(profileMeta, habitId);
    const topic = normalizeTopic(rawState.topic);
    const value = normalizeNumericValue(rawState.value);

    if (
      rawState.topic !== undefined &&
      rawState.topic !== null &&
      typeof rawState.topic !== 'string'
    ) {
      return { ok: false, error: `Invalid topic value for "${habitId}".` };
    }

    // Preserve numeric values on target habits & historical entries even if archived/modified.
    const hasValue = value !== null && value > 0;
    const isTargetMet =
      habit?.mode === 'target' &&
      habit.target !== undefined &&
      value !== null &&
      value >= habit.target;

    const completed = rawState.completed || isTargetMet || topic !== null;

    if (!completed && !hasValue && topic === null) {
      continue;
    }

    const entry: DailyHabitState = {
      completed: habit?.mode === 'target' ? isTargetMet || (rawState.completed && value === null) : completed,
      ...(value !== null && (value > 0 || habit?.mode === 'target') ? { value } : {}),
      ...(topic !== null ? { topic } : {}),
    };

    cleaned[habitId] = entry;
  }

  return { ok: true, day: cleaned };
}

function sanitizeProfileEntries(
  profileId: ProfileId,
  profileMeta: ProfileMeta,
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
    const dayResult = sanitizeDayEntries(profileMeta, rawDay);
    if (!dayResult.ok) {
      return dayResult;
    }
    if (Object.keys(dayResult.day).length > 0) {
      cleaned[dateKey] = dayResult.day;
    }
  }

  return { ok: true, entries: cleaned };
}

export function buildImportSummary(
  data: TrackerDataV2,
  migratedFromV1 = false,
): ImportSummary {
  let topicCount = 0;
  for (const profileId of PROFILE_IDS) {
    for (const day of Object.values(data.entries[profileId])) {
      for (const state of Object.values(day)) {
        if (normalizeTopic(state?.topic) !== null) {
          topicCount++;
        }
      }
    }
  }

  return {
    profileNames: {
      primary: data.profiles.primary.name,
      partner: data.profiles.partner.name,
    },
    habitCounts: {
      primary: data.profiles.primary.habits.filter((h) => !h.archived).length,
      partner: data.profiles.partner.habits.filter((h) => !h.archived).length,
    },
    totalDates: {
      primary: Object.keys(data.entries.primary).length,
      partner: Object.keys(data.entries.partner).length,
    },
    topicCount,
    exportedAt: data.updatedAt,
    migratedFromV1,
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

  const version = parsed.schemaVersion;
  if (version !== 1 && version !== APP_CONFIG.schemaVersion) {
    return {
      ok: false,
      error: `Unsupported backup schema version: ${String(version)}.`,
    };
  }

  if (!isRecord(parsed.profiles) || !isRecord(parsed.entries)) {
    return { ok: false, error: 'Backup file is missing required profiles or entries.' };
  }

  const migratedFromV1 = version === 1;
  const primaryMeta = migratedFromV1
    ? migrateV1ProfileMeta('primary', parsed.profiles.primary)
    : sanitizeV2ProfileMeta('primary', parsed.profiles.primary);
  const partnerMeta = migratedFromV1
    ? migrateV1ProfileMeta('partner', parsed.profiles.partner)
    : sanitizeV2ProfileMeta('partner', parsed.profiles.partner);

  const primaryEntries = sanitizeProfileEntries('primary', primaryMeta, parsed.entries.primary);
  if (!primaryEntries.ok) return primaryEntries;
  const partnerEntries = sanitizeProfileEntries('partner', partnerMeta, parsed.entries.partner);
  if (!partnerEntries.ok) return partnerEntries;

  const activeProfileId: ProfileId =
    parsed.activeProfileId === 'partner' ? 'partner' : 'primary';

  const data: TrackerDataV2 = {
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
      primary: primaryMeta,
      partner: partnerMeta,
    },
    entries: {
      primary: primaryEntries.entries,
      partner: partnerEntries.entries,
    },
  };

  return {
    ok: true,
    data,
    summary: buildImportSummary(data, migratedFromV1),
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
      migratedFromV1: false,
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
    migratedFromV1: validation.summary.migratedFromV1,
  };
}

export function saveTrackerData(
  data: TrackerDataV2,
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

export function serializeBackup(data: TrackerDataV2): string {
  return JSON.stringify(data, null, 2);
}

function mergeHabitLists(current: HabitConfig[], incoming: HabitConfig[]): HabitConfig[] {
  const byId = new Map<string, HabitConfig>();
  const ordered: HabitConfig[] = [];

  for (const h of current) {
    byId.set(h.id, h);
    ordered.push(h);
  }
  for (const h of incoming) {
    if (byId.has(h.id)) {
      const idx = ordered.findIndex((item) => item.id === h.id);
      ordered[idx] = h;
      byId.set(h.id, h);
    } else {
      byId.set(h.id, h);
      ordered.push(h);
    }
  }
  return ordered;
}

/**
 * Merges an imported dataset into the current dataset without losing custom habits,
 * completions, numeric progress, or saved notes/topics.
 */
export function mergeTrackerData(
  current: TrackerDataV2,
  incoming: TrackerDataV2,
  nowIso: string = new Date().toISOString(),
): TrackerDataV2 {
  const mergedEntries: Record<ProfileId, ProfileEntriesMap> = {
    primary: {},
    partner: {},
  };
  const mergedProfiles: Record<ProfileId, ProfileMeta> = {
    primary: {
      name: incoming.profiles.primary.name || current.profiles.primary.name,
      habits: mergeHabitLists(current.profiles.primary.habits, incoming.profiles.primary.habits),
      ...((current.profiles.primary.habitLabels || incoming.profiles.primary.habitLabels)
        ? {
            habitLabels: {
              ...(current.profiles.primary.habitLabels ?? {}),
              ...(incoming.profiles.primary.habitLabels ?? {}),
            },
          }
        : {}),
    },
    partner: {
      name: incoming.profiles.partner.name || current.profiles.partner.name,
      habits: mergeHabitLists(current.profiles.partner.habits, incoming.profiles.partner.habits),
      ...((current.profiles.partner.habitLabels || incoming.profiles.partner.habitLabels)
        ? {
            habitLabels: {
              ...(current.profiles.partner.habitLabels ?? {}),
              ...(incoming.profiles.partner.habitLabels ?? {}),
            },
          }
        : {}),
    },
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
        const curTopic = normalizeTopic(curState?.topic);
        const incTopic = normalizeTopic(incState?.topic);
        const topic = incTopic ?? curTopic;

        const curVal = normalizeNumericValue(curState?.value);
        const incVal = normalizeNumericValue(incState?.value);
        const value =
          curVal !== null && incVal !== null
            ? Math.max(curVal, incVal)
            : incVal ?? curVal;

        const completed = Boolean(curState?.completed || incState?.completed || topic !== null);
        if (completed || (value !== null && value > 0) || topic !== null) {
          nextDay[habitId] = {
            completed,
            ...(value !== null ? { value } : {}),
            ...(topic !== null ? { topic } : {}),
          };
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
    profiles: mergedProfiles,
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

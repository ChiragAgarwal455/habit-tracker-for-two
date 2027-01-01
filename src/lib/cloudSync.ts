import {
  collection,
  deleteField,
  doc,
  onSnapshot,
  setDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  APP_CONFIG,
  PROFILE_IDS,
  getHabitById,
} from '../config/habits';
import type {
  DailyHabitState,
  DayEntryMap,
  HabitConfig,
  ProfileEntriesMap,
  ProfileId,
  ProfileMeta,
  TrackerDataV2,
} from '../types/storage';
import { isValidDateKey } from './dates';
import { getFirebaseServices } from './firebase';
import {
  migrateV1ProfileMeta,
  normalizeNumericValue,
  normalizeTopic,
  sanitizeHabitConfig,
} from './storage';

export type CloudSyncStatus = 'disabled' | 'connecting' | 'synced' | 'syncing' | 'offline' | 'error';

export interface CloudMetaDoc {
  schemaVersion?: number;
  updatedAt?: string;
  lastBackupAt?: string | null;
  profiles?: Partial<
    Record<
      ProfileId,
      {
        name?: string;
        habits?: unknown[];
        habitLabels?: Record<string, string>;
        habitOverrides?: Record<string, { label?: string; description?: string }>;
      }
    >
  >;
}

export interface CloudEntryDoc {
  profileId?: string;
  dateKey?: string;
  updatedAt?: string;
  habits?: Record<
    string,
    { completed?: boolean; value?: number | null; topic?: string | null }
  >;
}

export function buildEntryDocId(profileId: ProfileId, dateKey: string): string {
  return `${profileId}_${dateKey}`;
}

function parseCloudProfileMeta(
  profileId: ProfileId,
  raw:
    | {
        name?: string;
        habits?: unknown[];
        habitLabels?: Record<string, string>;
        habitOverrides?: Record<string, { label?: string; description?: string }>;
      }
    | undefined,
): ProfileMeta {
  // Automatically migrate legacy v1 cloud meta documents that lack `habits[]`.
  if (!raw || !Array.isArray(raw.habits)) {
    return migrateV1ProfileMeta(profileId, raw);
  }

  const fallback = migrateV1ProfileMeta(profileId, raw);
  const seen = new Set<string>();
  const habits: HabitConfig[] = [];
  for (const item of raw.habits) {
    const clean = sanitizeHabitConfig(item);
    if (!clean || seen.has(clean.id)) continue;
    seen.add(clean.id);
    habits.push(clean);
  }

  const habitLabels: Record<string, string> = {};
  if (raw.habitLabels && typeof raw.habitLabels === 'object') {
    for (const [id, label] of Object.entries(raw.habitLabels)) {
      if (typeof label === 'string' && label.trim().length > 0) {
        habitLabels[id] = label.trim().slice(0, 60);
      }
    }
  }

  return {
    name: fallback.name,
    habits,
    ...(Object.keys(habitLabels).length > 0 ? { habitLabels } : {}),
  };
}

export function parseCloudMetaDoc(raw: CloudMetaDoc | undefined): {
  profiles: Record<ProfileId, ProfileMeta>;
  lastBackupAt: string | null;
  updatedAt: string;
} {
  return {
    profiles: {
      primary: parseCloudProfileMeta('primary', raw?.profiles?.primary),
      partner: parseCloudProfileMeta('partner', raw?.profiles?.partner),
    },
    lastBackupAt:
      typeof raw?.lastBackupAt === 'string' && !Number.isNaN(Date.parse(raw.lastBackupAt))
        ? raw.lastBackupAt
        : null,
    updatedAt:
      typeof raw?.updatedAt === 'string' && !Number.isNaN(Date.parse(raw.updatedAt))
        ? raw.updatedAt
        : new Date().toISOString(),
  };
}

export function parseCloudEntryDocs(
  docs: Array<{ id: string; data: CloudEntryDoc }>,
  profiles?: Record<ProfileId, ProfileMeta>,
): Record<ProfileId, ProfileEntriesMap> {
  const entries: Record<ProfileId, ProfileEntriesMap> = {
    primary: {},
    partner: {},
  };

  for (const item of docs) {
    const profileId = item.data.profileId;
    const dateKey = item.data.dateKey;
    if (
      (profileId !== 'primary' && profileId !== 'partner') ||
      typeof dateKey !== 'string' ||
      !isValidDateKey(dateKey)
    ) {
      continue;
    }

    const rawHabits = item.data.habits ?? {};
    const day: DayEntryMap = {};
    const profileMeta = profiles?.[profileId];

    for (const [habitId, rawState] of Object.entries(rawHabits)) {
      if (!rawState || typeof rawState !== 'object') continue;
      const habit = profileMeta ? getHabitById(profileMeta, habitId) : undefined;
      const topic = normalizeTopic(rawState.topic);
      const value = normalizeNumericValue(rawState.value);
      const isTargetMet =
        habit?.mode === 'target' &&
        habit.target !== undefined &&
        value !== null &&
        value >= habit.target;
      const completed =
        habit?.mode === 'target'
          ? isTargetMet || (Boolean(rawState.completed) && value === null)
          : Boolean(rawState.completed || topic !== null);

      if (completed || (value !== null && value > 0) || topic !== null) {
        day[habitId] = {
          completed,
          ...(value !== null && (value > 0 || habit?.mode === 'target') ? { value } : {}),
          ...(topic !== null ? { topic } : {}),
        };
      }
    }

    if (Object.keys(day).length > 0) {
      entries[profileId][dateKey] = day;
    }
  }

  return entries;
}

export interface SubscribeHandlers {
  onMeta: (
    meta: ReturnType<typeof parseCloudMetaDoc>,
    exists: boolean,
    fromCache: boolean,
    hasPendingWrites: boolean,
  ) => void;
  onEntries: (
    rawDocs: Array<{ id: string; data: CloudEntryDoc }>,
    docIds: string[],
    fromCache: boolean,
    hasPendingWrites: boolean,
  ) => void;
  onError: (message: string) => void;
}

export function subscribeToHousehold(uid: string, handlers: SubscribeHandlers): Unsubscribe {
  const services = getFirebaseServices();
  if (!services) {
    return () => {};
  }

  const metaRef = doc(services.db, 'households', uid, 'meta', 'settings');
  const entriesCol = collection(services.db, 'households', uid, 'entries');

  const unsubMeta = onSnapshot(
    metaRef,
    { includeMetadataChanges: true },
    (snap) => {
      handlers.onMeta(
        parseCloudMetaDoc(snap.data() as CloudMetaDoc | undefined),
        snap.exists(),
        snap.metadata.fromCache,
        snap.metadata.hasPendingWrites,
      );
    },
    (err) => {
      handlers.onError(err.message || 'Could not sync profile settings.');
    },
  );

  const unsubEntries = onSnapshot(
    entriesCol,
    { includeMetadataChanges: true },
    (snap) => {
      const docs = snap.docs.map((d) => ({
        id: d.id,
        data: d.data() as CloudEntryDoc,
      }));
      handlers.onEntries(
        docs,
        snap.docs.map((d) => d.id),
        snap.metadata.fromCache,
        snap.metadata.hasPendingWrites,
      );
    },
    (err) => {
      handlers.onError(err.message || 'Could not sync habit entries.');
    },
  );

  return () => {
    unsubMeta();
    unsubEntries();
  };
}

/**
 * Granularly updates a single habit field inside `households/{uid}/entries/{profileId}_{dateKey}`.
 * Using `{ merge: true }` + `deleteField()` ensures concurrent edits to different habits
 * or different profiles across multiple phones never overwrite one another.
 */
export async function writeHabitEntry(
  uid: string,
  profileId: ProfileId,
  dateKey: string,
  habitId: string,
  nextState: DailyHabitState | null,
): Promise<void> {
  const services = getFirebaseServices();
  if (!services) return;

  const ref = doc(
    services.db,
    'households',
    uid,
    'entries',
    buildEntryDocId(profileId, dateKey),
  );
  const nowIso = new Date().toISOString();

  const normalizedTopic = normalizeTopic(nextState?.topic);
  const normalizedValue = normalizeNumericValue(nextState?.value);
  const isEmpty =
    nextState === null ||
    (!nextState.completed && normalizedTopic === null && (normalizedValue === null || normalizedValue <= 0));

  if (isEmpty) {
    await setDoc(
      ref,
      {
        profileId,
        dateKey,
        updatedAt: nowIso,
        habits: {
          [habitId]: deleteField(),
        },
      },
      { merge: true },
    );
    return;
  }

  const habitPayload: Record<string, unknown> = {
    completed: Boolean(nextState.completed),
    value: normalizedValue !== null ? normalizedValue : deleteField(),
    topic: normalizedTopic !== null ? normalizedTopic : deleteField(),
  };

  await setDoc(
    ref,
    {
      profileId,
      dateKey,
      updatedAt: nowIso,
      habits: {
        [habitId]: habitPayload,
      },
    },
    { merge: true },
  );
}

export async function writeProfilesMeta(
  uid: string,
  profiles: Record<ProfileId, ProfileMeta>,
): Promise<void> {
  const services = getFirebaseServices();
  if (!services) return;

  const ref = doc(services.db, 'households', uid, 'meta', 'settings');
  await setDoc(
    ref,
    {
      schemaVersion: APP_CONFIG.schemaVersion,
      updatedAt: new Date().toISOString(),
      profiles,
    },
    { merge: true },
  );
}

export async function writeBackupTimestamp(
  uid: string,
  lastBackupAt: string,
): Promise<void> {
  const services = getFirebaseServices();
  if (!services) return;

  const ref = doc(services.db, 'households', uid, 'meta', 'settings');
  await setDoc(
    ref,
    {
      schemaVersion: APP_CONFIG.schemaVersion,
      updatedAt: lastBackupAt,
      lastBackupAt,
    },
    { merge: true },
  );
}

const MAX_BATCH_OPS = 400;

/**
 * Replaces the full cloud household (used for Restore/Import, Merge commit,
 * Upload local data, and Reset). Batches writes safely under Firestore's 500-op limit.
 */
export async function replaceCloudHousehold(
  uid: string,
  data: TrackerDataV2,
  existingEntryDocIds: string[],
): Promise<void> {
  const services = getFirebaseServices();
  if (!services) return;

  const nowIso = new Date().toISOString();
  const nextDocIds = new Set<string>();

  type BatchOp = () =>
    | { kind: 'set'; docId: string; payload: Record<string, unknown> }
    | { kind: 'delete'; docId: string };
  const ops: BatchOp[] = [];

  for (const profileId of PROFILE_IDS) {
    for (const [dateKey, day] of Object.entries(data.entries[profileId])) {
      if (Object.keys(day).length === 0) continue;
      const docId = buildEntryDocId(profileId, dateKey);
      nextDocIds.add(docId);
      ops.push(() => ({
        kind: 'set',
        docId,
        payload: {
          profileId,
          dateKey,
          updatedAt: nowIso,
          habits: day,
        },
      }));
    }
  }

  for (const oldId of existingEntryDocIds) {
    if (!nextDocIds.has(oldId)) {
      ops.push(() => ({ kind: 'delete', docId: oldId }));
    }
  }

  const metaRef = doc(services.db, 'households', uid, 'meta', 'settings');
  await setDoc(metaRef, {
    schemaVersion: APP_CONFIG.schemaVersion,
    updatedAt: nowIso,
    lastBackupAt: data.lastBackupAt,
    profiles: data.profiles,
  });

  for (let i = 0; i < ops.length; i += MAX_BATCH_OPS) {
    const chunk = ops.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(services.db);
    for (const build of chunk) {
      const op = build();
      const ref = doc(services.db, 'households', uid, 'entries', op.docId);
      if (op.kind === 'set') {
        batch.set(ref, op.payload);
      } else {
        batch.delete(ref);
      }
    }
    await batch.commit();
  }
}

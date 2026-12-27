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
  PROFILE_CONFIGS,
  PROFILE_IDS,
  getValidHabitIds,
  isTopicHabit,
} from '../config/habits';
import type {
  DailyHabitState,
  DayEntryMap,
  HabitOverride,
  ProfileEntriesMap,
  ProfileId,
  ProfileMeta,
  TrackerDataV1,
} from '../types/storage';
import { isValidDateKey } from './dates';
import { getFirebaseServices } from './firebase';
import { normalizeTopic } from './storage';

export type CloudSyncStatus = 'disabled' | 'connecting' | 'synced' | 'syncing' | 'offline' | 'error';

export interface CloudMetaDoc {
  schemaVersion: number;
  updatedAt?: string;
  lastBackupAt?: string | null;
  profiles?: Partial<
    Record<
      ProfileId,
      { name?: string; habitOverrides?: Record<string, HabitOverride> }
    >
  >;
}

export interface CloudEntryDoc {
  profileId?: string;
  dateKey?: string;
  updatedAt?: string;
  habits?: Record<string, { completed?: boolean; topic?: string | null }>;
}

export function buildEntryDocId(profileId: ProfileId, dateKey: string): string {
  return `${profileId}_${dateKey}`;
}

function cleanOverrides(
  profileId: ProfileId,
  raw: Record<string, HabitOverride> | undefined,
): Record<string, HabitOverride> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const validIds = getValidHabitIds(profileId);
  const out: Record<string, HabitOverride> = {};
  for (const [id, val] of Object.entries(raw)) {
    if (!validIds.has(id) || !val || typeof val !== 'object') continue;
    const label =
      typeof val.label === 'string' && val.label.trim().length > 0
        ? val.label.trim().slice(0, 60)
        : undefined;
    const description =
      typeof val.description === 'string' && val.description.trim().length > 0
        ? val.description.trim().slice(0, 100)
        : undefined;
    if (label || description) {
      out[id] = {
        ...(label ? { label } : {}),
        ...(description ? { description } : {}),
      };
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function parseCloudMetaDoc(raw: CloudMetaDoc | undefined): {
  profiles: Record<ProfileId, ProfileMeta>;
  lastBackupAt: string | null;
  updatedAt: string;
} {
  const primaryName = raw?.profiles?.primary?.name?.trim().slice(0, 40);
  const partnerName = raw?.profiles?.partner?.name?.trim().slice(0, 40);
  const primaryOverrides = cleanOverrides('primary', raw?.profiles?.primary?.habitOverrides);
  const partnerOverrides = cleanOverrides('partner', raw?.profiles?.partner?.habitOverrides);
  return {
    profiles: {
      primary: {
        name: primaryName || PROFILE_CONFIGS.primary.defaultName,
        ...(primaryOverrides ? { habitOverrides: primaryOverrides } : {}),
      },
      partner: {
        name: partnerName || PROFILE_CONFIGS.partner.defaultName,
        ...(partnerOverrides ? { habitOverrides: partnerOverrides } : {}),
      },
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

    for (const [habitId, rawState] of Object.entries(rawHabits)) {
      if (!rawState || typeof rawState !== 'object') continue;
      if (isTopicHabit(profileId, habitId)) {
        const topic = normalizeTopic(rawState.topic);
        const completed = Boolean(rawState.completed || topic !== null);
        if (completed || topic !== null) {
          day[habitId] = {
            completed,
            ...(topic !== null ? { topic } : {}),
          };
        }
      } else if (rawState.completed === true) {
        day[habitId] = { completed: true };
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
    entries: Record<ProfileId, ProfileEntriesMap>,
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
        parseCloudEntryDocs(docs),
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

  if (nextState === null || (!nextState.completed && !nextState.topic)) {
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

  const sanitized: DailyHabitState = isTopicHabit(profileId, habitId)
    ? {
        completed: true,
        ...(normalizeTopic(nextState.topic) !== null
          ? { topic: normalizeTopic(nextState.topic) }
          : {}),
      }
    : { completed: true };

  // When topic is explicitly cleared on a topic habit, delete the nested `topic` key cleanly.
  const habitPayload =
    isTopicHabit(profileId, habitId) && !sanitized.topic
      ? { completed: true, topic: deleteField() }
      : sanitized;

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

export async function writeProfileNames(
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
  data: TrackerDataV1,
  existingEntryDocIds: string[],
): Promise<void> {
  const services = getFirebaseServices();
  if (!services) return;

  const nowIso = new Date().toISOString();
  const nextDocIds = new Set<string>();

  type BatchOp = () => { kind: 'set'; docId: string; payload: Record<string, unknown> } | { kind: 'delete'; docId: string };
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

  // First commit metadata.
  const metaRef = doc(services.db, 'households', uid, 'meta', 'settings');
  await setDoc(metaRef, {
    schemaVersion: APP_CONFIG.schemaVersion,
    updatedAt: nowIso,
    lastBackupAt: data.lastBackupAt,
    profiles: data.profiles,
  });

  // Then commit entry sets/deletes in chunks.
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

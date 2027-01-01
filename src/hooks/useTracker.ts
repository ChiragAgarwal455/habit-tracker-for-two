import { useCallback, useEffect, useRef, useState } from 'react';
import {
  APP_CONFIG,
  PROFILE_CONFIGS,
  generateHabitId,
  getHabitById,
} from '../config/habits';
import {
  parseCloudEntryDocs,
  replaceCloudHousehold,
  subscribeToHousehold,
  writeBackupTimestamp,
  writeHabitEntry,
  writeProfilesMeta,
  type CloudEntryDoc,
  type CloudSyncStatus,
} from '../lib/cloudSync';
import {
  loadTrackerData,
  normalizeNumericValue,
  normalizeTopic,
  requestPersistentStorage,
  saveTrackerData,
} from '../lib/storage';
import type {
  DailyHabitState,
  HabitConfig,
  HabitMode,
  ProfileId,
  ProfileMeta,
  TrackerDataV2,
} from '../types/storage';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export interface ToastMessage {
  id: number;
  text: string;
  undoLabel?: string;
  onUndo?: () => void;
}

export interface StorageAlert {
  reason: 'corrupted' | 'unsupported-version' | 'storage-unavailable' | 'save-failed';
  message: string;
  rawPayload?: string;
}

export interface NewHabitInput {
  label: string;
  description: string;
  mode: HabitMode;
  target?: number;
  unit?: string;
  step?: number;
  hasTopic: boolean;
  topicLabel?: string;
  topicPlaceholder?: string;
}

const DEBOUNCE_MS = 350;

function updateDayHabit(
  prev: TrackerDataV2,
  profileId: ProfileId,
  dateKey: string,
  habitId: string,
  nextState: DailyHabitState | null,
): TrackerDataV2 {
  const profileEntries = { ...prev.entries[profileId] };
  const day = { ...(profileEntries[dateKey] ?? {}) };

  const topic = normalizeTopic(nextState?.topic);
  const value = normalizeNumericValue(nextState?.value);
  const empty =
    nextState === null ||
    (!nextState.completed && topic === null && (value === null || value <= 0));

  if (empty) {
    delete day[habitId];
  } else {
    day[habitId] = {
      completed: Boolean(nextState.completed),
      ...(value !== null ? { value } : {}),
      ...(topic !== null ? { topic } : {}),
    };
  }

  if (Object.keys(day).length === 0) {
    delete profileEntries[dateKey];
  } else {
    profileEntries[dateKey] = day;
  }

  return {
    ...prev,
    updatedAt: new Date().toISOString(),
    entries: {
      ...prev.entries,
      [profileId]: profileEntries,
    },
  };
}

function countAllLoggedDates(data: TrackerDataV2): number {
  return (
    Object.keys(data.entries.primary).length +
    Object.keys(data.entries.partner).length
  );
}

export interface UseTrackerOptions {
  cloudUserId?: string | null;
}

export function useTracker(options?: UseTrackerOptions) {
  const cloudUserId = options?.cloudUserId ?? null;

  const [initState] = useState(() => loadTrackerData());
  const [data, setData] = useState<TrackerDataV2>(
    initState.ok ? initState.data : initState.fallbackData,
  );
  const [storageAlert, setStorageAlert] = useState<StorageAlert | null>(
    initState.ok
      ? null
      : {
          reason: initState.reason,
          message: initState.message,
          rawPayload: initState.rawPayload,
        },
  );
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>(
    cloudUserId ? 'connecting' : 'disabled',
  );
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [hasCloudEntries, setHasCloudEntries] = useState<boolean | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const dataRef = useRef<TrackerDataV2>(data);
  dataRef.current = data;

  const cloudEntryDocIdsRef = useRef<string[]>([]);
  const latestCloudDocsRef = useRef<Array<{ id: string; data: CloudEntryDoc }> | null>(null);
  const localCacheBackupRef = useRef<TrackerDataV2>(
    initState.ok ? initState.data : initState.fallbackData,
  );
  const persistTimerRef = useRef<number | null>(null);
  const pendingCloudHabitWritesRef = useRef<
    Map<
      string,
      {
        timer: number;
        profileId: ProfileId;
        dateKey: string;
        habitId: string;
        nextState: DailyHabitState | null;
      }
    >
  >(new Map());
  const savedFadeTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const toastIdRef = useRef(0);
  const requestedPersistRef = useRef(false);

  // Immediately persist in-place when upgrading legacy v1 browser storage to v2.
  useEffect(() => {
    if (initState.ok && initState.migratedFromV1) {
      saveTrackerData(initState.data);
    }
  }, [initState]);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const showToast = useCallback(
    (
      text: string,
      opts?: { undoLabel?: string; onUndo?: () => void; durationMs?: number },
    ) => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      const id = ++toastIdRef.current;
      setToast({
        id,
        text,
        undoLabel: opts?.undoLabel,
        onUndo: opts?.onUndo,
      });
      toastTimerRef.current = window.setTimeout(() => {
        setToast((current) => (current?.id === id ? null : current));
        toastTimerRef.current = null;
      }, opts?.durationMs ?? (opts?.onUndo ? 6000 : 3000));
    },
    [],
  );

  const persistLocalNow = useCallback((snapshot: TrackerDataV2) => {
    if (persistTimerRef.current !== null) {
      window.clearTimeout(persistTimerRef.current);
      persistTimerRef.current = null;
    }
    const result = saveTrackerData(snapshot);
    if (result.ok) {
      setSaveStatus('saved');
      setStorageAlert((prev) => (prev?.reason === 'save-failed' ? null : prev));
      if (savedFadeTimerRef.current !== null) {
        window.clearTimeout(savedFadeTimerRef.current);
      }
      savedFadeTimerRef.current = window.setTimeout(() => {
        setSaveStatus((current) => (current === 'saved' ? 'idle' : current));
        savedFadeTimerRef.current = null;
      }, 2000);
    } else {
      setSaveStatus('error');
      setStorageAlert({
        reason: 'save-failed',
        message: result.error ?? 'Could not save entries to browser storage.',
      });
    }

    if (!requestedPersistRef.current) {
      requestedPersistRef.current = true;
      void requestPersistentStorage();
    }
  }, []);

  useEffect(() => {
    if (!cloudUserId) {
      setCloudStatus('disabled');
      setCloudError(null);
      setHasCloudEntries(null);
      return;
    }

    setCloudStatus('connecting');
    setCloudError(null);

    let metaReady = false;
    let entriesReady = false;
    let latestMetaFromCache = true;
    let latestEntriesFromCache = true;
    let latestMetaPending = false;
    let latestEntriesPending = false;

    const recomputeStatus = () => {
      if (!metaReady || !entriesReady) return;
      if (latestMetaPending || latestEntriesPending) {
        setCloudStatus(navigator.onLine ? 'syncing' : 'offline');
      } else if (!navigator.onLine && (latestMetaFromCache || latestEntriesFromCache)) {
        setCloudStatus('offline');
      } else {
        setCloudStatus('synced');
      }
    };

    const unsub = subscribeToHousehold(cloudUserId, {
      onMeta: (meta, exists, fromCache, hasPendingWrites) => {
        metaReady = true;
        latestMetaFromCache = fromCache;
        latestMetaPending = hasPendingWrites;
        if (exists) {
          setData((prev) => {
            const nextEntries = latestCloudDocsRef.current
              ? parseCloudEntryDocs(latestCloudDocsRef.current, meta.profiles)
              : prev.entries;
            const next: TrackerDataV2 = {
              ...prev,
              updatedAt: meta.updatedAt,
              lastBackupAt: meta.lastBackupAt,
              profiles: meta.profiles,
              entries: nextEntries,
            };
            dataRef.current = next;
            saveTrackerData(next);
            return next;
          });
        }
        setCloudError(null);
        recomputeStatus();
      },
      onEntries: (rawDocs, docIds, fromCache, hasPendingWrites) => {
        entriesReady = true;
        latestEntriesFromCache = fromCache;
        latestEntriesPending = hasPendingWrites;
        latestCloudDocsRef.current = rawDocs;
        cloudEntryDocIdsRef.current = docIds;
        setHasCloudEntries(docIds.length > 0);
        setData((prev) => {
          const parsedEntries = parseCloudEntryDocs(rawDocs, prev.profiles);
          const next: TrackerDataV2 = {
            ...prev,
            entries: parsedEntries,
          };
          dataRef.current = next;
          saveTrackerData(next);
          return next;
        });
        setCloudError(null);
        recomputeStatus();
      },
      onError: (message) => {
        setCloudStatus('error');
        setCloudError(message);
      },
    });

    const handleOnline = () => recomputeStatus();
    const handleOffline = () => setCloudStatus('offline');
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      unsub();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [cloudUserId]);

  const flushCloudWrites = useCallback(() => {
    if (!cloudUserId || pendingCloudHabitWritesRef.current.size === 0) return;
    const entries = Array.from(pendingCloudHabitWritesRef.current.values());
    pendingCloudHabitWritesRef.current.clear();
    setCloudStatus(navigator.onLine ? 'syncing' : 'offline');
    for (const pending of entries) {
      window.clearTimeout(pending.timer);
      void writeHabitEntry(
        cloudUserId,
        pending.profileId,
        pending.dateKey,
        pending.habitId,
        pending.nextState,
      ).catch((err) => {
        setCloudStatus('error');
        setCloudError(err instanceof Error ? err.message : 'Sync write failed.');
      });
    }
  }, [cloudUserId]);

  const commit = useCallback(
    (updater: (prev: TrackerDataV2) => TrackerDataV2, opts?: { debounce?: boolean }) => {
      const next = updater(dataRef.current);
      dataRef.current = next;
      setData(next);

      if (opts?.debounce) {
        setSaveStatus('saving');
        if (persistTimerRef.current !== null) {
          window.clearTimeout(persistTimerRef.current);
        }
        persistTimerRef.current = window.setTimeout(() => {
          persistLocalNow(dataRef.current);
        }, DEBOUNCE_MS);
      } else {
        persistLocalNow(next);
      }
    },
    [persistLocalNow],
  );

  const flushPendingSave = useCallback(() => {
    if (persistTimerRef.current !== null) {
      persistLocalNow(dataRef.current);
    }
    flushCloudWrites();
  }, [persistLocalNow, flushCloudWrites]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingSave();
      }
    };
    const handleBeforeUnload = () => flushPendingSave();
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      if (persistTimerRef.current !== null) {
        window.clearTimeout(persistTimerRef.current);
      }
      for (const pending of pendingCloudHabitWritesRef.current.values()) {
        window.clearTimeout(pending.timer);
      }
      pendingCloudHabitWritesRef.current.clear();
      if (savedFadeTimerRef.current !== null) {
        window.clearTimeout(savedFadeTimerRef.current);
      }
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, [flushPendingSave]);

  const syncHabitToCloud = useCallback(
    (
      profileId: ProfileId,
      dateKey: string,
      habitId: string,
      nextState: DailyHabitState | null,
      debounce = false,
    ) => {
      if (!cloudUserId) return;
      const key = `${profileId}_${dateKey}_${habitId}`;
      const existing = pendingCloudHabitWritesRef.current.get(key);
      if (existing) {
        window.clearTimeout(existing.timer);
        pendingCloudHabitWritesRef.current.delete(key);
      }

      if (debounce) {
        const timer = window.setTimeout(() => {
          pendingCloudHabitWritesRef.current.delete(key);
          setCloudStatus(navigator.onLine ? 'syncing' : 'offline');
          void writeHabitEntry(cloudUserId, profileId, dateKey, habitId, nextState).catch(
            (err) => {
              setCloudStatus('error');
              setCloudError(err instanceof Error ? err.message : 'Sync write failed.');
            },
          );
        }, DEBOUNCE_MS);
        pendingCloudHabitWritesRef.current.set(key, {
          timer,
          profileId,
          dateKey,
          habitId,
          nextState,
        });
      } else {
        setCloudStatus(navigator.onLine ? 'syncing' : 'offline');
        void writeHabitEntry(cloudUserId, profileId, dateKey, habitId, nextState).catch(
          (err) => {
            setCloudStatus('error');
            setCloudError(err instanceof Error ? err.message : 'Sync write failed.');
          },
        );
      }
    },
    [cloudUserId],
  );

  const persistProfilesMetaToCloud = useCallback(
    (nextProfiles: Record<ProfileId, ProfileMeta>) => {
      if (!cloudUserId) return;
      setCloudStatus(navigator.onLine ? 'syncing' : 'offline');
      void writeProfilesMeta(cloudUserId, nextProfiles).catch((err) => {
        setCloudStatus('error');
        setCloudError(err instanceof Error ? err.message : 'Sync write failed.');
      });
    },
    [cloudUserId],
  );

  const setActiveProfile = useCallback(
    (profileId: ProfileId) => {
      if (dataRef.current.activeProfileId === profileId) return;
      flushPendingSave();
      commit((prev) => ({
        ...prev,
        activeProfileId: profileId,
        updatedAt: new Date().toISOString(),
      }));
    },
    [commit, flushPendingSave],
  );

  const setHabitCompleted = useCallback(
    (profileId: ProfileId, dateKey: string, habitId: string, completed: boolean) => {
      const habit = getHabitById(dataRef.current.profiles[profileId], habitId);
      const currentState = dataRef.current.entries[profileId][dateKey]?.[habitId];
      const currentTopic = normalizeTopic(currentState?.topic);

      if (habit?.mode === 'target') {
        const target = habit.target && habit.target > 0 ? habit.target : 1;
        const nextState: DailyHabitState | null = completed
          ? {
              completed: true,
              value: target,
              ...(currentTopic !== null ? { topic: currentTopic } : {}),
            }
          : null;
        commit((prev) => updateDayHabit(prev, profileId, dateKey, habitId, nextState));
        syncHabitToCloud(profileId, dateKey, habitId, nextState);
        if (!completed && currentTopic !== null) {
          const prevVal = currentState?.value;
          showToast(`Removed note "${currentTopic}"`, {
            undoLabel: 'Undo',
            onUndo: () => {
              const restored: DailyHabitState = {
                completed: true,
                ...(prevVal !== undefined ? { value: prevVal } : { value: target }),
                topic: currentTopic,
              };
              commit((prev) => updateDayHabit(prev, profileId, dateKey, habitId, restored));
              syncHabitToCloud(profileId, dateKey, habitId, restored);
            },
          });
        }
        return;
      }

      if (completed) {
        const nextState: DailyHabitState = {
          completed: true,
          ...(currentTopic !== null ? { topic: currentTopic } : {}),
        };
        commit((prev) => updateDayHabit(prev, profileId, dateKey, habitId, nextState));
        syncHabitToCloud(profileId, dateKey, habitId, nextState);
      } else {
        commit((prev) => updateDayHabit(prev, profileId, dateKey, habitId, null));
        syncHabitToCloud(profileId, dateKey, habitId, null);
        if (currentTopic !== null) {
          showToast(`Removed note "${currentTopic}"`, {
            undoLabel: 'Undo',
            onUndo: () => {
              const restored: DailyHabitState = {
                completed: true,
                topic: currentTopic,
              };
              commit((prev) => updateDayHabit(prev, profileId, dateKey, habitId, restored));
              syncHabitToCloud(profileId, dateKey, habitId, restored);
            },
          });
        }
      }
    },
    [commit, showToast, syncHabitToCloud],
  );

  const setHabitValue = useCallback(
    (
      profileId: ProfileId,
      dateKey: string,
      habitId: string,
      rawValue: number,
      opts?: { immediate?: boolean },
    ) => {
      const habit = getHabitById(dataRef.current.profiles[profileId], habitId);
      const target = habit?.target && habit.target > 0 ? habit.target : 1;
      const value = normalizeNumericValue(rawValue) ?? 0;
      const currentTopic = normalizeTopic(
        dataRef.current.entries[profileId][dateKey]?.[habitId]?.topic,
      );

      const nextState: DailyHabitState | null =
        value > 0 || currentTopic !== null
          ? {
              completed: value >= target,
              value,
              ...(currentTopic !== null ? { topic: currentTopic } : {}),
            }
          : null;

      commit(
        (prev) => updateDayHabit(prev, profileId, dateKey, habitId, nextState),
        { debounce: !opts?.immediate },
      );
      syncHabitToCloud(profileId, dateKey, habitId, nextState, !opts?.immediate);
    },
    [commit, syncHabitToCloud],
  );

  const setHabitTopic = useCallback(
    (
      profileId: ProfileId,
      dateKey: string,
      habitId: string,
      rawTopic: string,
      opts?: { immediate?: boolean },
    ) => {
      const habit = getHabitById(dataRef.current.profiles[profileId], habitId);
      const normalized = normalizeTopic(rawTopic);
      const existing = dataRef.current.entries[profileId][dateKey]?.[habitId];
      const existingVal = normalizeNumericValue(existing?.value);

      let nextState: DailyHabitState | null;
      if (normalized !== null) {
        if (habit?.mode === 'target') {
          const target = habit.target && habit.target > 0 ? habit.target : 1;
          const val = existingVal ?? 0;
          nextState = {
            completed: val >= target,
            ...(existingVal !== null ? { value: existingVal } : {}),
            topic: normalized,
          };
        } else {
          // On checkbox habits, entering a topic auto-checks completion.
          nextState = { completed: true, topic: normalized };
        }
      } else {
        // Clearing text preserves existing check or numeric progress.
        nextState =
          existing?.completed || (existingVal !== null && existingVal > 0)
            ? {
                completed: Boolean(existing?.completed),
                ...(existingVal !== null ? { value: existingVal } : {}),
              }
            : null;
      }

      commit(
        (prev) => updateDayHabit(prev, profileId, dateKey, habitId, nextState),
        { debounce: !opts?.immediate },
      );
      syncHabitToCloud(profileId, dateKey, habitId, nextState, !opts?.immediate);
    },
    [commit, syncHabitToCloud],
  );

  const updateTopicEntry = useCallback(
    (profileId: ProfileId, habitId: string, dateKey: string, rawTopic: string) => {
      setHabitTopic(profileId, dateKey, habitId, rawTopic, { immediate: true });
    },
    [setHabitTopic],
  );

  const deleteTopicEntry = useCallback(
    (
      profileId: ProfileId,
      habitId: string,
      dateKey: string,
      keepDayProgress: boolean,
    ) => {
      const previous = dataRef.current.entries[profileId][dateKey]?.[habitId];
      const previousTopic = normalizeTopic(previous?.topic);
      const previousVal = normalizeNumericValue(previous?.value);

      const nextState: DailyHabitState | null = keepDayProgress
        ? {
            completed: Boolean(previous?.completed),
            ...(previousVal !== null ? { value: previousVal } : {}),
          }
        : null;

      commit((prev) => updateDayHabit(prev, profileId, dateKey, habitId, nextState));
      syncHabitToCloud(profileId, dateKey, habitId, nextState);

      if (previousTopic !== null) {
        showToast(`Deleted "${previousTopic}"`, {
          undoLabel: 'Undo',
          onUndo: () => {
            const restored: DailyHabitState = {
              completed: Boolean(previous?.completed),
              ...(previousVal !== null ? { value: previousVal } : {}),
              topic: previousTopic,
            };
            commit((prev) => updateDayHabit(prev, profileId, dateKey, habitId, restored));
            syncHabitToCloud(profileId, dateKey, habitId, restored);
          },
        });
      }
    },
    [commit, showToast, syncHabitToCloud],
  );

  const updateProfileName = useCallback(
    (profileId: ProfileId, rawName: string) => {
      const trimmed = rawName.trim().slice(0, 40);
      const nextName =
        trimmed.length > 0 ? trimmed : PROFILE_CONFIGS[profileId].defaultName;
      const nextProfiles: Record<ProfileId, ProfileMeta> = {
        ...dataRef.current.profiles,
        [profileId]: {
          ...dataRef.current.profiles[profileId],
          name: nextName,
        },
      };
      commit((prev) => ({
        ...prev,
        updatedAt: new Date().toISOString(),
        profiles: nextProfiles,
      }));
      persistProfilesMetaToCloud(nextProfiles);
    },
    [commit, persistProfilesMetaToCloud],
  );

  const addHabit = useCallback(
    (profileId: ProfileId, input: NewHabitInput): { ok: boolean; error?: string } => {
      const label = input.label.trim().slice(0, 60);
      if (!label) {
        return { ok: false, error: 'Please enter a habit name.' };
      }

      const meta = dataRef.current.profiles[profileId];
      const activeCount = meta.habits.filter((h) => !h.archived).length;
      if (activeCount >= APP_CONFIG.maxHabitsPerProfile) {
        return {
          ok: false,
          error: `Up to ${APP_CONFIG.maxHabitsPerProfile} active habits per profile.`,
        };
      }

      const existingIds = new Set(meta.habits.map((h) => h.id));
      const id = generateHabitId(label, existingIds);
      const target =
        input.mode === 'target' && input.target && input.target > 0
          ? input.target
          : undefined;
      const step =
        input.mode === 'target' && input.step && input.step > 0
          ? input.step
          : input.mode === 'target'
            ? 1
            : undefined;
      const unit =
        input.mode === 'target' && input.unit?.trim()
          ? input.unit.trim().slice(0, 20)
          : undefined;

      const newHabit: HabitConfig = {
        id,
        label,
        description: input.description.trim().slice(0, 100),
        mode: input.mode,
        ...(input.mode === 'target' ? { target: target ?? 1, step } : {}),
        ...(unit ? { unit } : {}),
        hasTopic: input.hasTopic,
        ...(input.hasTopic && input.topicLabel?.trim()
          ? { topicLabel: input.topicLabel.trim().slice(0, 40) }
          : input.hasTopic
            ? { topicLabel: 'Note / topic' }
            : {}),
        ...(input.hasTopic && input.topicPlaceholder?.trim()
          ? { topicPlaceholder: input.topicPlaceholder.trim().slice(0, 80) }
          : {}),
      };

      const nextMeta: ProfileMeta = {
        ...meta,
        habits: [...meta.habits, newHabit],
        habitLabels: {
          ...(meta.habitLabels ?? {}),
          [id]: label,
        },
      };
      const nextProfiles = { ...dataRef.current.profiles, [profileId]: nextMeta };

      commit((prev) => ({
        ...prev,
        updatedAt: new Date().toISOString(),
        profiles: nextProfiles,
      }));
      persistProfilesMetaToCloud(nextProfiles);
      return { ok: true };
    },
    [commit, persistProfilesMetaToCloud],
  );

  const updateHabit = useCallback(
    (profileId: ProfileId, habitId: string, patch: Partial<Omit<HabitConfig, 'id'>>) => {
      const meta = dataRef.current.profiles[profileId];
      const existingHabit = getHabitById(meta, habitId);
      if (!existingHabit) return;

      const nextLabel =
        patch.label !== undefined
          ? patch.label.trim().slice(0, 60) || existingHabit.label
          : existingHabit.label;
      const nextMode: HabitMode = patch.mode ?? existingHabit.mode;
      const nextTarget =
        nextMode === 'target'
          ? patch.target && patch.target > 0
            ? patch.target
            : existingHabit.target && existingHabit.target > 0
              ? existingHabit.target
              : 10
          : undefined;
      const nextStep =
        nextMode === 'target'
          ? patch.step && patch.step > 0
            ? patch.step
            : existingHabit.step && existingHabit.step > 0
              ? existingHabit.step
              : 1
          : undefined;
      const nextUnit =
        nextMode === 'target'
          ? patch.unit !== undefined
            ? patch.unit.trim().slice(0, 20) || undefined
            : existingHabit.unit
          : undefined;
      const nextHasTopic = patch.hasTopic ?? existingHabit.hasTopic;
      const nextTopicLabel =
        nextHasTopic
          ? patch.topicLabel !== undefined
            ? patch.topicLabel.trim().slice(0, 40) || 'Note / topic'
            : existingHabit.topicLabel || 'Note / topic'
          : existingHabit.topicLabel;

      const updatedHabit: HabitConfig = {
        id: habitId,
        label: nextLabel,
        description:
          patch.description !== undefined
            ? patch.description.trim().slice(0, 100)
            : existingHabit.description,
        mode: nextMode,
        ...(nextMode === 'target' ? { target: nextTarget, step: nextStep } : {}),
        ...(nextUnit ? { unit: nextUnit } : {}),
        hasTopic: nextHasTopic,
        ...(nextTopicLabel ? { topicLabel: nextTopicLabel } : {}),
        ...(existingHabit.topicPlaceholder
          ? { topicPlaceholder: existingHabit.topicPlaceholder }
          : {}),
        ...(patch.archived ?? existingHabit.archived ? { archived: true } : {}),
      };

      const nextMeta: ProfileMeta = {
        ...meta,
        habits: meta.habits.map((h) => (h.id === habitId ? updatedHabit : h)),
        habitLabels: {
          ...(meta.habitLabels ?? {}),
          [habitId]: nextLabel,
        },
      };
      const nextProfiles = { ...dataRef.current.profiles, [profileId]: nextMeta };

      commit((prev) => ({
        ...prev,
        updatedAt: new Date().toISOString(),
        profiles: nextProfiles,
      }));
      persistProfilesMetaToCloud(nextProfiles);
    },
    [commit, persistProfilesMetaToCloud],
  );

  const moveHabit = useCallback(
    (profileId: ProfileId, habitId: string, direction: 'up' | 'down') => {
      const meta = dataRef.current.profiles[profileId];
      const active = meta.habits.filter((h) => !h.archived);
      const archived = meta.habits.filter((h) => h.archived);
      const idx = active.findIndex((h) => h.id === habitId);
      if (idx === -1) return;
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= active.length) return;

      const nextActive = [...active];
      const [moved] = nextActive.splice(idx, 1);
      nextActive.splice(swapIdx, 0, moved);

      const nextProfiles = {
        ...dataRef.current.profiles,
        [profileId]: {
          ...meta,
          habits: [...nextActive, ...archived],
        },
      };
      commit((prev) => ({
        ...prev,
        updatedAt: new Date().toISOString(),
        profiles: nextProfiles,
      }));
      persistProfilesMetaToCloud(nextProfiles);
    },
    [commit, persistProfilesMetaToCloud],
  );

  const archiveHabit = useCallback(
    (profileId: ProfileId, habitId: string) => {
      const meta = dataRef.current.profiles[profileId];
      const habit = getHabitById(meta, habitId);
      if (!habit) return;
      const nextProfiles = {
        ...dataRef.current.profiles,
        [profileId]: {
          ...meta,
          habits: meta.habits.map((h) =>
            h.id === habitId ? { ...h, archived: true } : h,
          ),
          habitLabels: {
            ...(meta.habitLabels ?? {}),
            [habitId]: habit.label,
          },
        },
      };
      commit((prev) => ({
        ...prev,
        updatedAt: new Date().toISOString(),
        profiles: nextProfiles,
      }));
      persistProfilesMetaToCloud(nextProfiles);
      showToast(`Archived "${habit.label}"`);
    },
    [commit, persistProfilesMetaToCloud, showToast],
  );

  const restoreHabit = useCallback(
    (profileId: ProfileId, habitId: string) => {
      const meta = dataRef.current.profiles[profileId];
      const habit = getHabitById(meta, habitId);
      if (!habit) return;
      const nextProfiles = {
        ...dataRef.current.profiles,
        [profileId]: {
          ...meta,
          habits: meta.habits.map((h) => {
            if (h.id !== habitId) return h;
            const { archived: _ignored, ...rest } = h;
            return rest;
          }),
        },
      };
      commit((prev) => ({
        ...prev,
        updatedAt: new Date().toISOString(),
        profiles: nextProfiles,
      }));
      persistProfilesMetaToCloud(nextProfiles);
      showToast(`Restored "${habit.label}"`);
    },
    [commit, persistProfilesMetaToCloud, showToast],
  );

  const deleteHabit = useCallback(
    (profileId: ProfileId, habitId: string) => {
      const meta = dataRef.current.profiles[profileId];
      const habit = getHabitById(meta, habitId);
      if (!habit) return;
      // Preserve last known label so any existing Notes folder remains readable forever!
      const nextProfiles = {
        ...dataRef.current.profiles,
        [profileId]: {
          ...meta,
          habits: meta.habits.filter((h) => h.id !== habitId),
          habitLabels: {
            ...(meta.habitLabels ?? {}),
            [habitId]: habit.label,
          },
        },
      };
      commit((prev) => ({
        ...prev,
        updatedAt: new Date().toISOString(),
        profiles: nextProfiles,
      }));
      persistProfilesMetaToCloud(nextProfiles);
      showToast(`Removed "${habit.label}" from habit list`);
    },
    [commit, persistProfilesMetaToCloud, showToast],
  );

  const markBackupExported = useCallback(() => {
    const now = new Date().toISOString();
    commit((prev) => ({ ...prev, updatedAt: now, lastBackupAt: now }));
    if (cloudUserId) {
      void writeBackupTimestamp(cloudUserId, now).catch(() => {});
    }
  }, [commit, cloudUserId]);

  const dismissStorageAlert = useCallback(() => setStorageAlert(null), []);

  const replaceData = useCallback(
    (nextData: TrackerDataV2) => {
      flushPendingSave();
      const normalized: TrackerDataV2 = {
        ...nextData,
        schemaVersion: APP_CONFIG.schemaVersion,
        updatedAt: new Date().toISOString(),
      };
      commit(() => normalized);

      if (cloudUserId) {
        setCloudStatus(navigator.onLine ? 'syncing' : 'offline');
        void replaceCloudHousehold(
          cloudUserId,
          normalized,
          cloudEntryDocIdsRef.current,
        ).catch((err) => {
          setCloudStatus('error');
          setCloudError(err instanceof Error ? err.message : 'Cloud update failed.');
        });
      }
    },
    [commit, flushPendingSave, cloudUserId],
  );

  const uploadLocalCacheToCloud = useCallback(() => {
    if (!cloudUserId) return;
    replaceData(localCacheBackupRef.current);
    showToast('Uploaded local entries to cloud');
  }, [cloudUserId, replaceData, showToast]);

  const hasLocalEntriesToMigrate =
    Boolean(cloudUserId) &&
    hasCloudEntries === false &&
    countAllLoggedDates(localCacheBackupRef.current) > 0;

  return {
    data,
    saveStatus,
    cloudStatus,
    cloudError,
    hasLocalEntriesToMigrate,
    uploadLocalCacheToCloud,
    storageAlert,
    toast,
    dismissToast,
    dismissStorageAlert,
    flushPendingSave,
    setActiveProfile,
    setHabitCompleted,
    setHabitValue,
    setHabitTopic,
    updateTopicEntry,
    deleteTopicEntry,
    updateProfileName,
    addHabit,
    updateHabit,
    moveHabit,
    archiveHabit,
    restoreHabit,
    deleteHabit,
    markBackupExported,
    replaceData,
    showToast,
  };
}

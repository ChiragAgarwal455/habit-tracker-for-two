import { useCallback, useEffect, useRef, useState } from 'react';
import {
  APP_CONFIG,
  PROFILE_CONFIGS,
  getTopicHabitRef,
  isTopicHabit,
} from '../config/habits';
import {
  replaceCloudHousehold,
  subscribeToHousehold,
  writeBackupTimestamp,
  writeHabitEntry,
  writeProfileNames,
  type CloudSyncStatus,
} from '../lib/cloudSync';
import {
  loadTrackerData,
  normalizeTopic,
  requestPersistentStorage,
  saveTrackerData,
} from '../lib/storage';
import type {
  DailyHabitState,
  ProfileId,
  TrackerDataV1,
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

const TOPIC_DEBOUNCE_MS = 350;

function updateDayHabit(
  prev: TrackerDataV1,
  profileId: ProfileId,
  dateKey: string,
  habitId: string,
  nextState: DailyHabitState | null,
): TrackerDataV1 {
  const profileEntries = { ...prev.entries[profileId] };
  const day = { ...(profileEntries[dateKey] ?? {}) };

  if (nextState === null || (!nextState.completed && !nextState.topic)) {
    delete day[habitId];
  } else {
    day[habitId] = nextState;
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

function countAllLoggedDates(data: TrackerDataV1): number {
  return (
    Object.keys(data.entries.primary).length +
    Object.keys(data.entries.partner).length
  );
}

export interface UseTrackerOptions {
  /** Authenticated Firebase UID when cloud sync is active; null/undefined for local-only mode. */
  cloudUserId?: string | null;
}

export function useTracker(options?: UseTrackerOptions) {
  const cloudUserId = options?.cloudUserId ?? null;

  const [initState] = useState(() => loadTrackerData());
  const [data, setData] = useState<TrackerDataV1>(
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

  const dataRef = useRef<TrackerDataV1>(data);
  dataRef.current = data;

  const cloudEntryDocIdsRef = useRef<string[]>([]);
  const localCacheBackupRef = useRef<TrackerDataV1>(
    initState.ok ? initState.data : initState.fallbackData,
  );
  const persistTimerRef = useRef<number | null>(null);
  const cloudTopicTimerRef = useRef<{
    timer: number;
    profileId: ProfileId;
    dateKey: string;
    habitId: string;
    nextState: DailyHabitState | null;
  } | null>(null);
  const savedFadeTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const toastIdRef = useRef(0);
  const requestedPersistRef = useRef(false);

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

  const persistLocalNow = useCallback((snapshot: TrackerDataV1) => {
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

  // Subscribe to real-time Firestore updates whenever signed in.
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
            const next: TrackerDataV1 = {
              ...prev,
              updatedAt: meta.updatedAt,
              lastBackupAt: meta.lastBackupAt,
              profiles: meta.profiles,
            };
            dataRef.current = next;
            saveTrackerData(next);
            return next;
          });
        }
        setCloudError(null);
        recomputeStatus();
      },
      onEntries: (entries, docIds, fromCache, hasPendingWrites) => {
        entriesReady = true;
        latestEntriesFromCache = fromCache;
        latestEntriesPending = hasPendingWrites;
        cloudEntryDocIdsRef.current = docIds;
        setHasCloudEntries(docIds.length > 0);
        setData((prev) => {
          const next: TrackerDataV1 = {
            ...prev,
            entries,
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

  const flushCloudTopicWrite = useCallback(() => {
    const pending = cloudTopicTimerRef.current;
    if (!pending || !cloudUserId) return;
    window.clearTimeout(pending.timer);
    cloudTopicTimerRef.current = null;
    setCloudStatus(navigator.onLine ? 'syncing' : 'offline');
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
  }, [cloudUserId]);

  const commit = useCallback(
    (
      updater: (prev: TrackerDataV1) => TrackerDataV1,
      opts?: { debounce?: boolean },
    ) => {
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
        }, TOPIC_DEBOUNCE_MS);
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
    flushCloudTopicWrite();
  }, [persistLocalNow, flushCloudTopicWrite]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingSave();
      }
    };
    const handleBeforeUnload = () => {
      flushPendingSave();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      if (persistTimerRef.current !== null) {
        window.clearTimeout(persistTimerRef.current);
      }
      if (cloudTopicTimerRef.current !== null) {
        window.clearTimeout(cloudTopicTimerRef.current.timer);
      }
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

      if (
        cloudTopicTimerRef.current &&
        cloudTopicTimerRef.current.profileId === profileId &&
        cloudTopicTimerRef.current.dateKey === dateKey &&
        cloudTopicTimerRef.current.habitId === habitId
      ) {
        window.clearTimeout(cloudTopicTimerRef.current.timer);
        cloudTopicTimerRef.current = null;
      }

      if (debounce) {
        const timer = window.setTimeout(() => {
          cloudTopicTimerRef.current = null;
          setCloudStatus(navigator.onLine ? 'syncing' : 'offline');
          void writeHabitEntry(cloudUserId, profileId, dateKey, habitId, nextState).catch(
            (err) => {
              setCloudStatus('error');
              setCloudError(err instanceof Error ? err.message : 'Sync write failed.');
            },
          );
        }, TOPIC_DEBOUNCE_MS);
        cloudTopicTimerRef.current = {
          timer,
          profileId,
          dateKey,
          habitId,
          nextState,
        };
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

  // activeProfileId stays per-device so switching profiles on your phone never
  // yanks another device off the profile it is currently viewing.
  const setActiveProfile = useCallback(
    (profileId: ProfileId) => {
      if (dataRef.current.activeProfileId === profileId) {
        return;
      }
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
      if (isTopicHabit(profileId, habitId)) {
        const currentTopic = normalizeTopic(
          dataRef.current.entries[profileId][dateKey]?.[habitId]?.topic,
        );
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
            showToast(`Removed topic "${currentTopic}"`, {
              undoLabel: 'Undo',
              onUndo: () => {
                const restored: DailyHabitState = {
                  completed: true,
                  topic: currentTopic,
                };
                commit((prev) =>
                  updateDayHabit(prev, profileId, dateKey, habitId, restored),
                );
                syncHabitToCloud(profileId, dateKey, habitId, restored);
              },
            });
          }
        }
        return;
      }

      const nextState: DailyHabitState | null = completed ? { completed: true } : null;
      commit((prev) => updateDayHabit(prev, profileId, dateKey, habitId, nextState));
      syncHabitToCloud(profileId, dateKey, habitId, nextState);
    },
    [commit, showToast, syncHabitToCloud],
  );

  const setHabitTopic = useCallback(
    (
      profileId: ProfileId,
      dateKey: string,
      habitId: string,
      rawTopic: string,
      opts?: { immediate?: boolean },
    ) => {
      const normalized = normalizeTopic(rawTopic);
      const existing = dataRef.current.entries[profileId][dateKey]?.[habitId];
      const nextState: DailyHabitState | null =
        normalized !== null
          ? { completed: true, topic: normalized }
          : existing?.completed
            ? { completed: true }
            : null;

      commit(
        (prev) => updateDayHabit(prev, profileId, dateKey, habitId, nextState),
        { debounce: !opts?.immediate },
      );
      syncHabitToCloud(profileId, dateKey, habitId, nextState, !opts?.immediate);
    },
    [commit, syncHabitToCloud],
  );

  const updateTopicByDate = useCallback(
    (dateKey: string, rawTopic: string) => {
      const { profileId, habitId } = getTopicHabitRef();
      setHabitTopic(profileId, dateKey, habitId, rawTopic, { immediate: true });
    },
    [setHabitTopic],
  );

  const deleteTopicByDate = useCallback(
    (dateKey: string, keepCompleted: boolean) => {
      const { profileId, habitId } = getTopicHabitRef();
      const previousState = dataRef.current.entries[profileId][dateKey]?.[habitId];
      const previousTopic = normalizeTopic(previousState?.topic);
      const nextState: DailyHabitState | null = keepCompleted
        ? { completed: true }
        : null;

      commit((prev) => updateDayHabit(prev, profileId, dateKey, habitId, nextState));
      syncHabitToCloud(profileId, dateKey, habitId, nextState);

      if (previousTopic !== null) {
        showToast(`Deleted "${previousTopic}"`, {
          undoLabel: 'Undo',
          onUndo: () => {
            const restored: DailyHabitState = {
              completed: true,
              topic: previousTopic,
            };
            commit((prev) =>
              updateDayHabit(prev, profileId, dateKey, habitId, restored),
            );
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
      const nextProfiles = {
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

      if (cloudUserId) {
        setCloudStatus(navigator.onLine ? 'syncing' : 'offline');
        void writeProfileNames(cloudUserId, nextProfiles).catch((err) => {
          setCloudStatus('error');
          setCloudError(err instanceof Error ? err.message : 'Sync write failed.');
        });
      }
    },
    [commit, cloudUserId],
  );

  const updateProfileHabits = useCallback(
    (
      profileId: ProfileId,
      nextOverrides: Record<string, { label?: string; description?: string }>,
    ) => {
      const cleaned: Record<string, { label?: string; description?: string }> = {};
      for (const defaultHabit of PROFILE_CONFIGS[profileId].habits) {
        const raw = nextOverrides[defaultHabit.id];
        if (!raw) continue;
        const label = raw.label?.trim().slice(0, 60);
        const description = raw.description?.trim().slice(0, 100);
        const labelDiffers = Boolean(label && label !== defaultHabit.label);
        const descDiffers = Boolean(
          description && description !== defaultHabit.description,
        );
        if (labelDiffers || descDiffers) {
          cleaned[defaultHabit.id] = {
            ...(labelDiffers ? { label } : {}),
            ...(descDiffers ? { description } : {}),
          };
        }
      }

      const currentProfile = dataRef.current.profiles[profileId];
      const nextProfileMeta = {
        name: currentProfile.name,
        ...(Object.keys(cleaned).length > 0 ? { habitOverrides: cleaned } : {}),
      };
      const nextProfiles = {
        ...dataRef.current.profiles,
        [profileId]: nextProfileMeta,
      };

      commit((prev) => ({
        ...prev,
        updatedAt: new Date().toISOString(),
        profiles: nextProfiles,
      }));

      if (cloudUserId) {
        setCloudStatus(navigator.onLine ? 'syncing' : 'offline');
        void writeProfileNames(cloudUserId, nextProfiles).catch((err) => {
          setCloudStatus('error');
          setCloudError(err instanceof Error ? err.message : 'Sync write failed.');
        });
      }
    },
    [commit, cloudUserId],
  );

  const markBackupExported = useCallback(() => {
    const now = new Date().toISOString();
    commit((prev) => ({
      ...prev,
      updatedAt: now,
      lastBackupAt: now,
    }));
    if (cloudUserId) {
      void writeBackupTimestamp(cloudUserId, now).catch(() => {
        // Non-fatal; backup file is already downloaded locally.
      });
    }
  }, [commit, cloudUserId]);

  const dismissStorageAlert = useCallback(() => {
    setStorageAlert(null);
  }, []);

  const replaceData = useCallback(
    (nextData: TrackerDataV1) => {
      flushPendingSave();
      const normalized: TrackerDataV1 = {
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
    setHabitTopic,
    updateTopicByDate,
    deleteTopicByDate,
    updateProfileName,
    updateProfileHabits,
    markBackupExported,
    replaceData,
    showToast,
  };
}

import { useEffect, useId, useRef, useState } from 'react';
import {
  Download,
  Upload,
  Check,
  AlertCircle,
  Trash2,
  ShieldAlert,
  Cloud,
  LogOut,
  RotateCcw,
} from 'lucide-react';
import { PROFILE_CONFIGS, PROFILE_IDS, resolveProfileHabits } from '../config/habits';
import type { StorageAlert } from '../hooks/useTracker';
import type { CloudSyncStatus } from '../lib/cloudSync';
import { getTodayLocal } from '../lib/dates';
import {
  createEmptyData,
  mergeTrackerData,
  serializeBackup,
  validateImportPayload,
} from '../lib/storage';
import type { HabitOverride, ImportSummary, ProfileId, TrackerDataV1 } from '../types/storage';

interface SettingsPageProps {
  data: TrackerDataV1;
  storageAlert: StorageAlert | null;
  cloudConfigured: boolean;
  cloudStatus: CloudSyncStatus;
  cloudError: string | null;
  userEmail: string | null;
  hasLocalEntriesToMigrate: boolean;
  onUploadLocalToCloud: () => void;
  onSignOut: () => void;
  onUpdateProfileName: (profileId: ProfileId, name: string) => void;
  onUpdateProfileHabits: (
    profileId: ProfileId,
    overrides: Record<string, HabitOverride>,
  ) => void;
  onExportBackup: () => void;
  onReplaceData: (nextData: TrackerDataV1) => void;
  onNotify: (message: string) => void;
}

interface PendingImport {
  data: TrackerDataV1;
  summary: ImportSummary;
  fileName: string;
}

function triggerDownload(filename: string, contents: string, mimeType: string) {
  const blob = new Blob([contents], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function buildDraftHabits(
  data: TrackerDataV1,
): Record<ProfileId, Record<string, { label: string; description: string }>> {
  const result: Record<ProfileId, Record<string, { label: string; description: string }>> = {
    primary: {},
    partner: {},
  };
  for (const profileId of PROFILE_IDS) {
    for (const habit of resolveProfileHabits(profileId, data.profiles[profileId])) {
      result[profileId][habit.id] = {
        label: habit.label,
        description: habit.description,
      };
    }
  }
  return result;
}

function formatBackupTimestamp(iso: string | null): string {
  if (!iso) return 'No backup downloaded yet';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function SettingsPage({
  data,
  storageAlert,
  cloudConfigured,
  cloudStatus,
  cloudError,
  userEmail,
  hasLocalEntriesToMigrate,
  onUploadLocalToCloud,
  onSignOut,
  onUpdateProfileName,
  onUpdateProfileHabits,
  onExportBackup,
  onReplaceData,
  onNotify,
}: SettingsPageProps) {
  const fileInputId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [draftNames, setDraftNames] = useState<Record<ProfileId, string>>({
    primary: data.profiles.primary.name,
    partner: data.profiles.partner.name,
  });
  const [editingHabitsProfile, setEditingHabitsProfile] = useState<ProfileId>('primary');
  const [draftHabits, setDraftHabits] = useState<
    Record<ProfileId, Record<string, { label: string; description: string }>>
  >(() => buildDraftHabits(data));
  const [importError, setImportError] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  // Sync draft names and habits if data changes via import, cloud sync, or reset.
  useEffect(() => {
    setDraftNames({
      primary: data.profiles.primary.name,
      partner: data.profiles.partner.name,
    });
    setDraftHabits(buildDraftHabits(data));
  }, [data.profiles.primary, data.profiles.partner]);

  const handleSaveHabits = (e: React.FormEvent) => {
    e.preventDefault();
    const profileId = editingHabitsProfile;
    const overrides: Record<string, HabitOverride> = {};
    for (const habit of PROFILE_CONFIGS[profileId].habits) {
      const draft = draftHabits[profileId][habit.id];
      overrides[habit.id] = {
        label: draft?.label ?? habit.label,
        description: draft?.description ?? habit.description,
      };
    }
    onUpdateProfileHabits(profileId, overrides);
    onNotify(`Saved habits for ${data.profiles[profileId].name}`);
  };

  const handleResetHabits = (profileId: ProfileId) => {
    onUpdateProfileHabits(profileId, {});
    onNotify(`Reset default habits for ${data.profiles[profileId].name}`);
  };

  const currentResolvedHabits = resolveProfileHabits(
    editingHabitsProfile,
    data.profiles[editingHabitsProfile],
  );
  const habitsDirty = currentResolvedHabits.some((habit) => {
    const draft = draftHabits[editingHabitsProfile][habit.id];
    if (!draft) return false;
    return (
      draft.label.trim() !== habit.label ||
      draft.description.trim() !== habit.description
    );
  });
  const hasCustomHabits = Boolean(
    data.profiles[editingHabitsProfile].habitOverrides &&
      Object.keys(data.profiles[editingHabitsProfile].habitOverrides!).length > 0,
  );

  const handleSaveNames = (e: React.FormEvent) => {
    e.preventDefault();
    for (const profileId of PROFILE_IDS) {
      onUpdateProfileName(profileId, draftNames[profileId]);
    }
    onNotify('Profile names saved');
  };

  const handleExport = () => {
    const filename = `habit-tracker-backup-${getTodayLocal()}.json`;
    const nowIso = new Date().toISOString();
    const snapshot: TrackerDataV1 = {
      ...data,
      updatedAt: nowIso,
      lastBackupAt: nowIso,
    };
    triggerDownload(filename, serializeBackup(snapshot), 'application/json');
    onExportBackup();
    onNotify('Backup downloaded');
  };

  const handleDownloadRawRecovery = () => {
    if (!storageAlert?.rawPayload) return;
    triggerDownload(
      `habit-tracker-raw-recovery-${getTodayLocal()}.txt`,
      storageAlert.rawPayload,
      'text/plain',
    );
    onNotify('Raw recovery file downloaded');
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input value so re-selecting the same file triggers onChange again.
    e.target.value = '';
    if (!file) return;

    setImportError(null);
    setPendingImport(null);

    try {
      const text = await file.text();
      const validation = validateImportPayload(text);
      if (!validation.ok) {
        setImportError(validation.error);
        return;
      }
      setPendingImport({
        data: validation.data,
        summary: validation.summary,
        fileName: file.name,
      });
    } catch {
      setImportError('Could not read the selected file.');
    }
  };

  const applyImport = (mode: 'merge' | 'replace') => {
    if (!pendingImport) return;
    if (mode === 'merge') {
      const merged = mergeTrackerData(data, pendingImport.data);
      onReplaceData(merged);
      onNotify('Backup merged with existing data');
    } else {
      onReplaceData(pendingImport.data);
      onNotify('Backup restored');
    }
    setPendingImport(null);
    setImportError(null);
  };

  const handleConfirmClearAll = () => {
    setConfirmClearOpen(false);
    setPendingImport(null);
    setImportError(null);
    onReplaceData(createEmptyData());
    onNotify('All local data cleared');
  };

  const namesDirty =
    draftNames.primary.trim() !== data.profiles.primary.name ||
    draftNames.partner.trim() !== data.profiles.partner.name;

  return (
    <div className="flex flex-col gap-5">
      <header className="px-1">
        <h2 className="font-display text-2xl font-medium tracking-tight text-ink">
          Settings
        </h2>
        <p className="mt-1 text-xs text-ink-muted">
          Editable profile names and local JSON backups
        </p>
      </header>

      {storageAlert?.rawPayload && (
        <section
          role="alert"
          className="rounded-[var(--radius-card)] border border-warning/35 bg-warning-soft p-4 text-xs text-warning"
        >
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="flex-1">
              <p className="font-medium">Unreadable saved data detected</p>
              <p className="mt-1 leading-relaxed">
                You can download the raw saved text before importing a backup or starting fresh.
              </p>
              <button
                type="button"
                onClick={handleDownloadRawRecovery}
                className="mt-2.5 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-warning/40 bg-ivory px-3 py-1.5 text-xs font-medium text-warning hover:bg-ivory/80"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Download raw recovery file
              </button>
            </div>
          </div>
        </section>
      )}

      <section
        aria-labelledby="settings-profiles-heading"
        className="rounded-[var(--radius-card)] border border-hairline bg-ivory p-4 shadow-[var(--shadow-card)] sm:p-5"
      >
        <h3
          id="settings-profiles-heading"
          className="font-display text-lg font-medium text-ink"
        >
          Profiles
        </h3>
        <form onSubmit={handleSaveNames} className="mt-3 flex flex-col gap-3">
          {PROFILE_IDS.map((profileId) => {
            const config = PROFILE_CONFIGS[profileId];
            const dotColor = config.accent === 'sage' ? 'bg-sage' : 'bg-clay';
            const label =
              profileId === 'primary' ? 'First profile name' : 'Second profile name';
            const inputId = `profile-name-${profileId}`;

            return (
              <div key={profileId}>
                <label
                  htmlFor={inputId}
                  className="mb-1.5 flex items-center gap-2 text-xs font-medium text-ink-muted"
                >
                  <span
                    aria-hidden="true"
                    className={`h-2.5 w-2.5 rounded-full ${dotColor}`}
                  />
                  <span>{label}</span>
                </label>
                <input
                  id={inputId}
                  type="text"
                  maxLength={40}
                  value={draftNames[profileId]}
                  onChange={(e) =>
                    setDraftNames((prev) => ({
                      ...prev,
                      [profileId]: e.target.value,
                    }))
                  }
                  className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-hairline-strong bg-ivory px-3 py-2 text-sm text-ink focus:border-ink/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ink/20"
                />
              </div>
            );
          })}

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={!namesDirty}
              className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg bg-ink px-4 py-2 text-xs font-medium text-ivory transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ink/40 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Save names
            </button>
          </div>
        </form>
      </section>

      <section
        aria-labelledby="settings-habits-heading"
        className="rounded-[var(--radius-card)] border border-hairline bg-ivory p-4 shadow-[var(--shadow-card)] sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3
              id="settings-habits-heading"
              className="font-display text-lg font-medium text-ink"
            >
              Edit Habits
            </h3>
            <p className="mt-0.5 text-xs text-ink-muted">
              Rename labels or goals anytime — past history and streaks stay intact.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Choose profile to edit habits"
            className="inline-flex shrink-0 rounded-lg border border-hairline bg-sand/75 p-0.5 text-xs font-medium"
          >
            {PROFILE_IDS.map((pid) => {
              const active = editingHabitsProfile === pid;
              const dotColor = PROFILE_CONFIGS[pid].accent === 'sage' ? 'bg-sage' : 'bg-clay';
              return (
                <button
                  key={pid}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setEditingHabitsProfile(pid)}
                  className={[
                    'inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-md px-2.5 transition-colors',
                    active
                      ? 'bg-ivory text-ink shadow-[0_1px_2px_rgba(38,34,31,0.06)]'
                      : 'text-ink-muted hover:text-ink',
                  ].join(' ')}
                >
                  <span aria-hidden="true" className={`h-2 w-2 rounded-full ${dotColor}`} />
                  <span className="max-w-[90px] truncate">{data.profiles[pid].name}</span>
                </button>
              );
            })}
          </div>
        </div>

        <form onSubmit={handleSaveHabits} className="mt-4 flex flex-col gap-3">
          {PROFILE_CONFIGS[editingHabitsProfile].habits.map((defaultHabit, idx) => {
            const draft = draftHabits[editingHabitsProfile][defaultHabit.id] ?? {
              label: defaultHabit.label,
              description: defaultHabit.description,
            };
            const labelId = `habit-label-${editingHabitsProfile}-${defaultHabit.id}`;
            const descId = `habit-desc-${editingHabitsProfile}-${defaultHabit.id}`;

            return (
              <div
                key={defaultHabit.id}
                className="rounded-[var(--radius-control)] border border-hairline bg-linen/70 p-3"
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold tracking-wide text-ink-subtle uppercase">
                    Habit {idx + 1}
                  </span>
                  {defaultHabit.hasTopic && (
                    <span className="rounded-full border border-clay-border bg-clay-soft px-2 py-0.5 text-[10px] font-medium text-clay">
                      Includes topic field
                    </span>
                  )}
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor={labelId}
                      className="mb-1 block text-[11px] font-medium text-ink-muted"
                    >
                      Name
                    </label>
                    <input
                      id={labelId}
                      type="text"
                      maxLength={60}
                      value={draft.label}
                      onChange={(e) =>
                        setDraftHabits((prev) => ({
                          ...prev,
                          [editingHabitsProfile]: {
                            ...prev[editingHabitsProfile],
                            [defaultHabit.id]: {
                              ...draft,
                              label: e.target.value,
                            },
                          },
                        }))
                      }
                      className="min-h-[40px] w-full rounded-lg border border-hairline-strong bg-ivory px-2.5 py-1.5 text-sm text-ink focus:border-ink/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ink/20"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={descId}
                      className="mb-1 block text-[11px] font-medium text-ink-muted"
                    >
                      Goal / subtitle
                    </label>
                    <input
                      id={descId}
                      type="text"
                      maxLength={100}
                      value={draft.description}
                      onChange={(e) =>
                        setDraftHabits((prev) => ({
                          ...prev,
                          [editingHabitsProfile]: {
                            ...prev[editingHabitsProfile],
                            [defaultHabit.id]: {
                              ...draft,
                              description: e.target.value,
                            },
                          },
                        }))
                      }
                      className="min-h-[40px] w-full rounded-lg border border-hairline-strong bg-ivory px-2.5 py-1.5 text-sm text-ink focus:border-ink/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ink/20"
                    />
                  </div>
                </div>
              </div>
            );
          })}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {hasCustomHabits ? (
              <button
                type="button"
                onClick={() => handleResetHabits(editingHabitsProfile)}
                className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-hairline-strong bg-ivory px-3 py-1.5 text-xs font-medium text-ink-muted transition-colors hover:bg-sand hover:text-ink"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset defaults
              </button>
            ) : (
              <span />
            )}

            <button
              type="submit"
              disabled={!habitsDirty}
              className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg bg-ink px-4 py-2 text-xs font-medium text-ivory transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ink/40 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Save habits
            </button>
          </div>
        </form>
      </section>

      <section
        aria-labelledby="settings-cloud-heading"
        className="rounded-[var(--radius-card)] border border-hairline bg-ivory p-4 shadow-[var(--shadow-card)] sm:p-5"
      >
        <div className="flex items-center justify-between gap-2">
          <h3
            id="settings-cloud-heading"
            className="flex items-center gap-2 font-display text-lg font-medium text-ink"
          >
            <Cloud className="h-4 w-4 text-sage" aria-hidden="true" />
            Cloud Sync
          </h3>
          {cloudConfigured && (
            <span className="rounded-full border border-hairline bg-sand/70 px-2.5 py-0.5 text-[11px] font-medium text-ink-muted capitalize">
              {cloudStatus}
            </span>
          )}
        </div>

        {cloudConfigured && userEmail ? (
          <div className="mt-2.5 flex flex-col gap-3 text-xs text-ink-muted">
            <p className="leading-relaxed">
              Signed in as <strong className="font-medium text-ink">{userEmail}</strong>.
              Habits, streaks, history, and topics sync automatically across every device
              signed into this account.
            </p>

            {cloudError && (
              <p
                role="alert"
                className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-danger"
              >
                {cloudError}
              </p>
            )}

            {hasLocalEntriesToMigrate && (
              <div className="rounded-[var(--radius-control)] border border-sage-border bg-sage-soft/55 p-3 text-ink">
                <p className="leading-relaxed">
                  Your cloud workspace is empty, but this browser has saved local entries.
                  Upload them so all your devices share them?
                </p>
                <button
                  type="button"
                  onClick={onUploadLocalToCloud}
                  className="mt-2 cursor-pointer rounded-lg bg-sage px-3 py-1.5 text-xs font-medium text-ivory transition-opacity hover:opacity-90"
                >
                  Upload local entries to cloud
                </button>
              </div>
            )}

            <div>
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-hairline-strong bg-ivory px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-sand focus-visible:ring-2 focus-visible:ring-ink/30 focus-visible:outline-none"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Sign out on this device
              </button>
            </div>
          </div>
        ) : (
          <p className="mt-2 text-xs leading-relaxed text-ink-muted">
            Running in local-only mode. Add Firebase credentials in your environment
            (see <code className="rounded bg-sand px-1 py-0.5 text-[11px]">.env.example</code>{' '}
            and README) to enable real-time sync across laptops and phones.
          </p>
        )}
      </section>

      <section
        aria-labelledby="settings-backup-heading"
        className="rounded-[var(--radius-card)] border border-hairline bg-ivory p-4 shadow-[var(--shadow-card)] sm:p-5"
      >
        <h3
          id="settings-backup-heading"
          className="font-display text-lg font-medium text-ink"
        >
          Backup &amp; Restore
        </h3>
        <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
          {cloudConfigured
            ? 'Download a JSON backup occasionally as an extra offline copy you fully own.'
            : 'Entries are stored privately in this browser only. Download a JSON backup occasionally to protect against cleared browser data or switching devices. Safari may clear inactive site storage after 7 days unless saved to the Home Screen.'}
        </p>

        <p className="mt-3 text-xs text-ink-subtle tabular-nums">
          Last backup:{' '}
          <span className="font-medium text-ink-muted">
            {formatBackupTimestamp(data.lastBackupAt)}
          </span>
        </p>

        <div className="mt-4 flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-control)] border border-sage-border bg-sage-soft px-4 py-2 text-sm font-medium text-sage transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-sage/40 focus-visible:outline-none sm:flex-none"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Export JSON
          </button>

          <label
            htmlFor={fileInputId}
            className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-control)] border border-hairline-strong bg-ivory px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-sand focus-within:ring-2 focus-within:ring-ink/30 sm:flex-none"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>Import JSON</span>
            <input
              ref={fileInputRef}
              id={fileInputId}
              type="file"
              accept="application/json,.json"
              onChange={handleFileSelect}
              className="sr-only"
            />
          </label>
        </div>

        {importError && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-[var(--radius-control)] border border-danger/30 bg-danger-soft px-3 py-2.5 text-xs text-danger"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{importError}</span>
          </div>
        )}

        {pendingImport && (
          <div
            role="region"
            aria-label="Backup import preview"
            className="mt-3 rounded-[var(--radius-control)] border border-hairline-strong bg-sand/55 p-3.5 text-xs text-ink"
          >
            <p className="font-medium">
              Ready to import <span className="break-all">{pendingImport.fileName}</span>
            </p>
            <ul className="mt-2 space-y-1 text-ink-muted tabular-nums">
              <li>
                {pendingImport.summary.profileNames.primary}:{' '}
                {pendingImport.summary.totalDates.primary} logged{' '}
                {pendingImport.summary.totalDates.primary === 1 ? 'day' : 'days'}
              </li>
              <li>
                {pendingImport.summary.profileNames.partner}:{' '}
                {pendingImport.summary.totalDates.partner} logged{' '}
                {pendingImport.summary.totalDates.partner === 1 ? 'day' : 'days'} ·{' '}
                {pendingImport.summary.topicCount}{' '}
                {pendingImport.summary.topicCount === 1 ? 'topic' : 'topics'}
              </li>
            </ul>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => applyImport('merge')}
                className="cursor-pointer rounded-lg bg-sage px-3 py-1.5 text-xs font-medium text-ivory transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-sage/40 focus-visible:outline-none"
              >
                Merge with existing
              </button>
              <button
                type="button"
                onClick={() => applyImport('replace')}
                className="cursor-pointer rounded-lg border border-hairline-strong bg-ivory px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-sand focus-visible:ring-2 focus-visible:ring-ink/30 focus-visible:outline-none"
              >
                Replace all data
              </button>
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:text-ink"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>

      <section
        aria-labelledby="settings-reset-heading"
        className="rounded-[var(--radius-card)] border border-hairline bg-ivory p-4 shadow-[var(--shadow-card)] sm:p-5"
      >
        <h3
          id="settings-reset-heading"
          className="font-display text-lg font-medium text-ink"
        >
          Reset
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-ink-muted">
          Permanently clear all saved check-ins, topics, and custom names from this browser.
        </p>

        {!confirmClearOpen ? (
          <button
            type="button"
            onClick={() => setConfirmClearOpen(true)}
            className="mt-3 inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-danger/35 bg-danger-soft/60 px-3.5 py-2 text-xs font-medium text-danger transition-colors hover:bg-danger-soft focus-visible:ring-2 focus-visible:ring-danger/40 focus-visible:outline-none"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Clear all local data
          </button>
        ) : (
          <div
            role="alertdialog"
            aria-label="Confirm clearing all data"
            className="mt-3 rounded-[var(--radius-control)] border border-danger/35 bg-danger-soft/75 p-3 text-xs text-ink"
          >
            <p className="leading-relaxed">
              This will erase all entries for both profiles from this browser. Consider
              exporting a JSON backup first.
            </p>
            <div className="mt-2.5 flex items-center gap-2">
              <button
                type="button"
                onClick={handleConfirmClearAll}
                className="cursor-pointer rounded-lg bg-danger px-3 py-1.5 text-xs font-medium text-ivory transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-danger/40 focus-visible:outline-none"
              >
                Yes, clear all data
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearOpen(false)}
                className="cursor-pointer rounded-lg border border-hairline-strong bg-ivory px-3 py-1.5 text-xs font-medium text-ink-muted hover:text-ink"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

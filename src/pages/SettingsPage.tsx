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
  Plus,
  Archive,
  RotateCcw,
  ArrowUp,
  ArrowDown,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import {
  APP_CONFIG,
  PROFILE_CONFIGS,
  PROFILE_IDS,
  getActiveHabits,
  getArchivedHabits,
} from '../config/habits';
import type { NewHabitInput, StorageAlert } from '../hooks/useTracker';
import type { CloudSyncStatus } from '../lib/cloudSync';
import { getTodayLocal } from '../lib/dates';
import {
  createEmptyData,
  mergeTrackerData,
  serializeBackup,
  validateImportPayload,
} from '../lib/storage';
import type {
  HabitConfig,
  HabitMode,
  ImportSummary,
  ProfileId,
  TrackerDataV2,
} from '../types/storage';

interface SettingsPageProps {
  data: TrackerDataV2;
  storageAlert: StorageAlert | null;
  cloudConfigured: boolean;
  cloudStatus: CloudSyncStatus;
  cloudError: string | null;
  userEmail: string | null;
  hasLocalEntriesToMigrate: boolean;
  onUploadLocalToCloud: () => void;
  onSignOut: () => void;
  onUpdateProfileName: (profileId: ProfileId, name: string) => void;
  onAddHabit: (profileId: ProfileId, input: NewHabitInput) => { ok: boolean; error?: string };
  onUpdateHabit: (
    profileId: ProfileId,
    habitId: string,
    patch: Partial<Omit<HabitConfig, 'id'>>,
  ) => void;
  onMoveHabit: (profileId: ProfileId, habitId: string, dir: 'up' | 'down') => void;
  onArchiveHabit: (profileId: ProfileId, habitId: string) => void;
  onRestoreHabit: (profileId: ProfileId, habitId: string) => void;
  onDeleteHabit: (profileId: ProfileId, habitId: string) => void;
  onExportBackup: () => void;
  onReplaceData: (nextData: TrackerDataV2) => void;
  onNotify: (message: string) => void;
}

interface PendingImport {
  data: TrackerDataV2;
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
  onAddHabit,
  onUpdateHabit,
  onMoveHabit,
  onArchiveHabit,
  onRestoreHabit,
  onDeleteHabit,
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
  const [manageProfileId, setManageProfileId] = useState<ProfileId>('primary');
  const [addingOpen, setAddingOpen] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newMode, setNewMode] = useState<HabitMode>('checkbox');
  const [newTarget, setNewTarget] = useState('2000');
  const [newUnit, setNewUnit] = useState('steps');
  const [newStep, setNewStep] = useState('100');
  const [newHasTopic, setNewHasTopic] = useState(false);
  const [newTopicLabel, setNewTopicLabel] = useState('Note / topic');
  const [addError, setAddError] = useState<string | null>(null);

  const [expandedHabitId, setExpandedHabitId] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const [importError, setImportError] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  useEffect(() => {
    setDraftNames({
      primary: data.profiles.primary.name,
      partner: data.profiles.partner.name,
    });
  }, [data.profiles.primary.name, data.profiles.partner.name]);

  const activeHabits = getActiveHabits(data.profiles[manageProfileId]);
  const archivedHabits = getArchivedHabits(data.profiles[manageProfileId]);

  const handleSaveNames = (e: React.FormEvent) => {
    e.preventDefault();
    for (const profileId of PROFILE_IDS) {
      onUpdateProfileName(profileId, draftNames[profileId]);
    }
    onNotify('Profile names saved');
  };

  const resetAddForm = () => {
    setNewLabel('');
    setNewDesc('');
    setNewMode('checkbox');
    setNewTarget('2000');
    setNewUnit('steps');
    setNewStep('100');
    setNewHasTopic(false);
    setNewTopicLabel('Note / topic');
    setAddError(null);
    setAddingOpen(false);
  };

  const handleCreateHabit = (e: React.FormEvent) => {
    e.preventDefault();
    const targetVal = Number(newTarget);
    const stepVal = Number(newStep);
    const res = onAddHabit(manageProfileId, {
      label: newLabel,
      description: newDesc,
      mode: newMode,
      ...(newMode === 'target'
        ? {
            target: Number.isFinite(targetVal) && targetVal > 0 ? targetVal : 10,
            unit: newUnit,
            step: Number.isFinite(stepVal) && stepVal > 0 ? stepVal : 1,
          }
        : {}),
      hasTopic: newHasTopic,
      ...(newHasTopic ? { topicLabel: newTopicLabel } : {}),
    });
    if (!res.ok) {
      setAddError(res.error ?? 'Could not add habit.');
      return;
    }
    onNotify(`Added "${newLabel.trim()}"`);
    resetAddForm();
  };

  const handleExport = () => {
    const filename = `habit-tracker-backup-${getTodayLocal()}.json`;
    const nowIso = new Date().toISOString();
    const snapshot: TrackerDataV2 = {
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
          Profiles, flexible habits, cloud sync, and local JSON backups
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
                Download the raw saved text before importing a backup or starting fresh.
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

      {/* Profiles */}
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
                  <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${dotColor}`} />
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
              className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg bg-ink px-4 py-2 text-xs font-medium text-ivory transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Save names
            </button>
          </div>
        </form>
      </section>

      {/* Manage Habits */}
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
              Manage Habits
            </h3>
            <p className="mt-0.5 text-xs text-ink-muted">
              Add, remove, reorder, use sliders/targets, or attach note fields.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Choose profile to manage habits"
            className="inline-flex shrink-0 rounded-lg border border-hairline bg-sand/75 p-0.5 text-xs font-medium"
          >
            {PROFILE_IDS.map((pid) => {
              const active = manageProfileId === pid;
              const dotColor = PROFILE_CONFIGS[pid].accent === 'sage' ? 'bg-sage' : 'bg-clay';
              return (
                <button
                  key={pid}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setManageProfileId(pid);
                    setExpandedHabitId(null);
                    setAddingOpen(false);
                  }}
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

        <div className="mt-4 flex flex-col gap-2.5">
          {activeHabits.map((habit, idx) => (
            <HabitEditorCard
              key={habit.id}
              habit={habit}
              index={idx}
              total={activeHabits.length}
              expanded={expandedHabitId === habit.id}
              onToggleExpand={() =>
                setExpandedHabitId((prev) => (prev === habit.id ? null : habit.id))
              }
              onMove={(dir) => onMoveHabit(manageProfileId, habit.id, dir)}
              onSave={(patch) => {
                onUpdateHabit(manageProfileId, habit.id, patch);
                onNotify(`Saved "${patch.label ?? habit.label}"`);
                setExpandedHabitId(null);
              }}
              onArchive={() => onArchiveHabit(manageProfileId, habit.id)}
            />
          ))}
        </div>

        {/* Add habit button / inline form */}
        {!addingOpen ? (
          <button
            type="button"
            onClick={() => setAddingOpen(true)}
            disabled={activeHabits.length >= APP_CONFIG.maxHabitsPerProfile}
            className="mt-3 flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-dashed border-hairline-strong bg-linen/70 px-4 py-2 text-xs font-medium text-ink transition-colors hover:bg-sand disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add habit ({activeHabits.length}/{APP_CONFIG.maxHabitsPerProfile})
          </button>
        ) : (
          <form
            onSubmit={handleCreateHabit}
            className="mt-3 rounded-[var(--radius-control)] border border-hairline-strong bg-linen/80 p-3.5"
          >
            <p className="mb-2.5 text-xs font-semibold text-ink">
              New habit for {data.profiles[manageProfileId].name}
            </p>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="new-habit-name"
                  className="mb-1 block text-[11px] font-medium text-ink-muted"
                >
                  Name
                </label>
                <input
                  id="new-habit-name"
                  type="text"
                  maxLength={60}
                  value={newLabel}
                  onChange={(e) => {
                    setNewLabel(e.target.value);
                    if (addError) setAddError(null);
                  }}
                  placeholder="e.g., Walking steps"
                  className="min-h-[40px] w-full rounded-lg border border-hairline-strong bg-ivory px-2.5 py-1.5 text-sm text-ink"
                />
              </div>

              <div>
                <label
                  htmlFor="new-habit-desc"
                  className="mb-1 block text-[11px] font-medium text-ink-muted"
                >
                  Goal / subtitle
                </label>
                <input
                  id="new-habit-desc"
                  type="text"
                  maxLength={100}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="e.g., Hit 2,000 steps today"
                  className="min-h-[40px] w-full rounded-lg border border-hairline-strong bg-ivory px-2.5 py-1.5 text-sm text-ink"
                />
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setNewMode('checkbox')}
                className={[
                  'cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium',
                  newMode === 'checkbox'
                    ? 'border-ink bg-ink text-ivory'
                    : 'border-hairline-strong bg-ivory text-ink-muted',
                ].join(' ')}
              >
                Checkbox
              </button>
              <button
                type="button"
                onClick={() => setNewMode('target')}
                className={[
                  'cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium',
                  newMode === 'target'
                    ? 'border-ink bg-ink text-ivory'
                    : 'border-hairline-strong bg-ivory text-ink-muted',
                ].join(' ')}
              >
                Slider &amp; target
              </button>
            </div>

            {newMode === 'target' && (
              <div className="mt-2.5 grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] text-ink-muted">Target</label>
                  <input
                    type="number"
                    min={1}
                    step="any"
                    value={newTarget}
                    onChange={(e) => setNewTarget(e.target.value)}
                    className="min-h-[38px] w-full rounded-lg border border-hairline-strong bg-ivory px-2.5 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-ink-muted">Unit</label>
                  <input
                    type="text"
                    maxLength={20}
                    value={newUnit}
                    onChange={(e) => setNewUnit(e.target.value)}
                    placeholder="steps"
                    className="min-h-[38px] w-full rounded-lg border border-hairline-strong bg-ivory px-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-ink-muted">Step</label>
                  <input
                    type="number"
                    min={0.1}
                    step="any"
                    value={newStep}
                    onChange={(e) => setNewStep(e.target.value)}
                    className="min-h-[38px] w-full rounded-lg border border-hairline-strong bg-ivory px-2.5 text-sm tabular-nums"
                  />
                </div>
              </div>
            )}

            <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-ink">
              <input
                type="checkbox"
                checked={newHasTopic}
                onChange={(e) => setNewHasTopic(e.target.checked)}
                className="h-4 w-4 accent-sage"
              />
              <span>Include text / topic field (creates a folder in Notes)</span>
            </label>

            {newHasTopic && (
              <div className="mt-2">
                <input
                  type="text"
                  maxLength={40}
                  value={newTopicLabel}
                  onChange={(e) => setNewTopicLabel(e.target.value)}
                  placeholder="Field label (e.g., Topic studied)"
                  className="min-h-[38px] w-full rounded-lg border border-hairline-strong bg-ivory px-2.5 text-sm"
                />
              </div>
            )}

            {addError && (
              <p role="alert" className="mt-2 text-xs text-danger">
                {addError}
              </p>
            )}

            <div className="mt-3 flex items-center gap-2">
              <button
                type="submit"
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg bg-ink px-3.5 py-1.5 text-xs font-medium text-ivory"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Add habit
              </button>
              <button
                type="button"
                onClick={resetAddForm}
                className="min-h-[38px] cursor-pointer rounded-lg border border-hairline-strong bg-ivory px-3 py-1.5 text-xs font-medium text-ink-muted hover:bg-sand hover:text-ink"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* Archived habits */}
        {archivedHabits.length > 0 && (
          <div className="mt-4 border-t border-hairline pt-3">
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              className="flex w-full cursor-pointer items-center justify-between text-xs font-medium text-ink-muted hover:text-ink"
            >
              <span>Archived habits ({archivedHabits.length})</span>
              {showArchived ? (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            {showArchived && (
              <ul className="mt-2 flex flex-col gap-2">
                {archivedHabits.map((h) => (
                  <li
                    key={h.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-hairline bg-linen/60 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-ink">{h.label}</p>
                      <p className="text-[11px] text-ink-subtle">
                        History &amp; Notes folder preserved
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onRestoreHabit(manageProfileId, h.id)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-sage-border bg-sage-soft px-2.5 py-1 text-[11px] font-medium text-sage"
                      >
                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        Restore
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteHabit(manageProfileId, h.id)}
                        aria-label={`Remove ${h.label} from archived list`}
                        className="cursor-pointer rounded-md p-1.5 text-ink-muted hover:bg-danger-soft hover:text-danger"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* Cloud Sync */}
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
              Habits, streaks, history, and notes sync automatically across every device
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
                className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-hairline-strong bg-ivory px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-sand"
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

      {/* Backup & Restore */}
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
            : 'Entries are stored privately in this browser only. Download a JSON backup occasionally to protect against cleared browser data or switching devices.'}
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
            className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-control)] border border-sage-border bg-sage-soft px-4 py-2 text-sm font-medium text-sage transition-opacity hover:opacity-90 sm:flex-none"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Export JSON
          </button>

          <label
            htmlFor={fileInputId}
            className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-control)] border border-hairline-strong bg-ivory px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-sand sm:flex-none"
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
              {pendingImport.summary.migratedFromV1 && (
                <span className="ml-1.5 rounded bg-ivory px-1.5 py-0.5 text-[10px] text-ink-muted">
                  v1 → v2 auto-upgrade
                </span>
              )}
            </p>
            <ul className="mt-2 space-y-1 text-ink-muted tabular-nums">
              <li>
                {pendingImport.summary.profileNames.primary}:{' '}
                {pendingImport.summary.habitCounts.primary} habits ·{' '}
                {pendingImport.summary.totalDates.primary} logged{' '}
                {pendingImport.summary.totalDates.primary === 1 ? 'day' : 'days'}
              </li>
              <li>
                {pendingImport.summary.profileNames.partner}:{' '}
                {pendingImport.summary.habitCounts.partner} habits ·{' '}
                {pendingImport.summary.totalDates.partner} logged{' '}
                {pendingImport.summary.totalDates.partner === 1 ? 'day' : 'days'}
              </li>
              <li>
                {pendingImport.summary.topicCount}{' '}
                {pendingImport.summary.topicCount === 1 ? 'note' : 'notes'} total
              </li>
            </ul>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => applyImport('merge')}
                className="cursor-pointer rounded-lg bg-sage px-3 py-1.5 text-xs font-medium text-ivory"
              >
                Merge with existing
              </button>
              <button
                type="button"
                onClick={() => applyImport('replace')}
                className="cursor-pointer rounded-lg border border-hairline-strong bg-ivory px-3 py-1.5 text-xs font-medium text-ink hover:bg-sand"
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

      {/* Reset */}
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
          Permanently clear all saved check-ins, notes, and custom habits from this browser.
        </p>

        {!confirmClearOpen ? (
          <button
            type="button"
            onClick={() => setConfirmClearOpen(true)}
            className="mt-3 inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-danger/35 bg-danger-soft/60 px-3.5 py-2 text-xs font-medium text-danger hover:bg-danger-soft"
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
              This will erase all entries for both profiles. Consider exporting a JSON backup first.
            </p>
            <div className="mt-2.5 flex items-center gap-2">
              <button
                type="button"
                onClick={handleConfirmClearAll}
                className="cursor-pointer rounded-lg bg-danger px-3 py-1.5 text-xs font-medium text-ivory"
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

function HabitEditorCard({
  habit,
  index,
  total,
  expanded,
  onToggleExpand,
  onMove,
  onSave,
  onArchive,
}: {
  habit: HabitConfig;
  index: number;
  total: number;
  expanded: boolean;
  onToggleExpand: () => void;
  onMove: (dir: 'up' | 'down') => void;
  onSave: (patch: Partial<Omit<HabitConfig, 'id'>>) => void;
  onArchive: () => void;
}) {
  const [label, setLabel] = useState(habit.label);
  const [description, setDescription] = useState(habit.description);
  const [mode, setMode] = useState<HabitMode>(habit.mode);
  const [target, setTarget] = useState(String(habit.target ?? 2000));
  const [unit, setUnit] = useState(habit.unit ?? '');
  const [step, setStep] = useState(String(habit.step ?? 100));
  const [hasTopic, setHasTopic] = useState(habit.hasTopic);
  const [topicLabel, setTopicLabel] = useState(habit.topicLabel ?? 'Note / topic');

  useEffect(() => {
    setLabel(habit.label);
    setDescription(habit.description);
    setMode(habit.mode);
    setTarget(String(habit.target ?? 2000));
    setUnit(habit.unit ?? '');
    setStep(String(habit.step ?? 100));
    setHasTopic(habit.hasTopic);
    setTopicLabel(habit.topicLabel ?? 'Note / topic');
  }, [habit]);

  return (
    <div className="overflow-hidden rounded-[var(--radius-control)] border border-hairline bg-linen/65">
      <div className="flex items-center justify-between gap-2 px-3 py-2.5">
        <button
          type="button"
          onClick={onToggleExpand}
          aria-expanded={expanded}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
        >
          {expanded ? (
            <ChevronDown className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
          )}
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-ink">{habit.label}</p>
            <p className="text-[11px] text-ink-subtle">
              {habit.mode === 'target'
                ? `Slider · ${habit.target}${habit.unit ? ` ${habit.unit}` : ''}`
                : 'Checkbox'}
              {habit.hasTopic ? ' · + Note folder' : ''}
            </p>
          </div>
        </button>

        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            disabled={index === 0}
            onClick={() => onMove('up')}
            aria-label={`Move ${habit.label} up`}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-ink-muted hover:bg-sand hover:text-ink disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={index === total - 1}
            onClick={() => onMove('down')}
            aria-label={`Move ${habit.label} down`}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-ink-muted hover:bg-sand hover:text-ink disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-hairline bg-ivory px-3 py-3">
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-ink-muted">
                Name
              </label>
              <input
                type="text"
                maxLength={60}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                className="min-h-[38px] w-full rounded-lg border border-hairline-strong bg-ivory px-2.5 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-ink-muted">
                Goal / subtitle
              </label>
              <input
                type="text"
                maxLength={100}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="min-h-[38px] w-full rounded-lg border border-hairline-strong bg-ivory px-2.5 text-sm"
              />
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setMode('checkbox')}
              className={[
                'cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-medium',
                mode === 'checkbox'
                  ? 'border-ink bg-ink text-ivory'
                  : 'border-hairline-strong bg-ivory text-ink-muted',
              ].join(' ')}
            >
              Checkbox
            </button>
            <button
              type="button"
              onClick={() => setMode('target')}
              className={[
                'cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-medium',
                mode === 'target'
                  ? 'border-ink bg-ink text-ivory'
                  : 'border-hairline-strong bg-ivory text-ink-muted',
              ].join(' ')}
            >
              Slider &amp; target
            </button>
          </div>

          {mode === 'target' && (
            <div className="mt-2.5 grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-[11px] text-ink-muted">Target</label>
                <input
                  type="number"
                  min={1}
                  step="any"
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                  className="min-h-[36px] w-full rounded-lg border border-hairline-strong bg-ivory px-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-ink-muted">Unit</label>
                <input
                  type="text"
                  maxLength={20}
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder="steps"
                  className="min-h-[36px] w-full rounded-lg border border-hairline-strong bg-ivory px-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-ink-muted">Step</label>
                <input
                  type="number"
                  min={0.1}
                  step="any"
                  value={step}
                  onChange={(e) => setStep(e.target.value)}
                  className="min-h-[36px] w-full rounded-lg border border-hairline-strong bg-ivory px-2 text-sm tabular-nums"
                />
              </div>
            </div>
          )}

          <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-ink">
            <input
              type="checkbox"
              checked={hasTopic}
              onChange={(e) => setHasTopic(e.target.checked)}
              className="h-4 w-4 accent-sage"
            />
            <span>Include text / topic field</span>
          </label>

          {hasTopic && (
            <div className="mt-2">
              <input
                type="text"
                maxLength={40}
                value={topicLabel}
                onChange={(e) => setTopicLabel(e.target.value)}
                placeholder="Field label"
                className="min-h-[36px] w-full rounded-lg border border-hairline-strong bg-ivory px-2.5 text-sm"
              />
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={onArchive}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-hairline-strong bg-ivory px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:bg-sand hover:text-ink"
            >
              <Archive className="h-3.5 w-3.5" aria-hidden="true" />
              Archive
            </button>

            <button
              type="button"
              onClick={() =>
                onSave({
                  label,
                  description,
                  mode,
                  ...(mode === 'target'
                    ? {
                        target: Math.max(1, Number(target) || 1),
                        unit,
                        step: Math.max(0.1, Number(step) || 1),
                      }
                    : {}),
                  hasTopic,
                  ...(hasTopic ? { topicLabel } : {}),
                })
              }
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-ink px-3 py-1.5 text-xs font-medium text-ivory"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Save changes
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

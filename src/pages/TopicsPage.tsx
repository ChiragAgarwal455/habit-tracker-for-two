import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Folder,
  FolderOpen,
  ChevronDown,
  ChevronRight,
  Pencil,
  Trash2,
  Check,
  X,
  ArrowUpRight,
} from 'lucide-react';
import { ProfileSwitcher } from '../components/ProfileSwitcher';
import { PROFILE_CONFIGS } from '../config/habits';
import { formatTopicDate } from '../lib/dates';
import { formatNumber } from '../lib/progress';
import { getNoteFolders, type NoteFolderStatus } from '../lib/topics';
import type { ProfileId, TrackerDataV2 } from '../types/storage';

interface TopicsPageProps {
  data: TrackerDataV2;
  onProfileChange: (profileId: ProfileId) => void;
  onEditTopic: (
    profileId: ProfileId,
    habitId: string,
    dateKey: string,
    nextTopic: string,
  ) => void;
  onDeleteTopic: (
    profileId: ProfileId,
    habitId: string,
    dateKey: string,
    keepDayProgress: boolean,
  ) => void;
  onOpenDate: (profileId: ProfileId, dateKey: string) => void;
}

const STATUS_BADGE_LABEL: Record<Exclude<NoteFolderStatus, 'active'>, string> = {
  'topic-disabled': 'Text field off',
  archived: 'Archived',
  orphaned: 'Saved history',
};

export function TopicsPage({
  data,
  onProfileChange,
  onEditTopic,
  onDeleteTopic,
  onOpenDate,
}: TopicsPageProps) {
  const activeProfileId = data.activeProfileId;
  const accent = PROFILE_CONFIGS[activeProfileId].accent;
  const profileNames = {
    primary: data.profiles.primary.name,
    partner: data.profiles.partner.name,
  };

  const folders = useMemo(
    () => getNoteFolders(data, activeProfileId),
    [data, activeProfileId],
  );

  // Folders expand/collapse independently; default open when only 1 folder exists.
  const [openMap, setOpenMap] = useState<Record<string, boolean>>({});
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [draftTopic, setDraftTopic] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);

  const isFolderOpen = (habitId: string) => {
    const key = `${activeProfileId}:${habitId}`;
    if (key in openMap) return openMap[key];
    return folders.length === 1;
  };

  const toggleFolder = (habitId: string) => {
    const key = `${activeProfileId}:${habitId}`;
    setOpenMap((prev) => ({
      ...prev,
      [key]: !isFolderOpen(habitId),
    }));
  };

  const accentBadge =
    accent === 'sage'
      ? 'border-sage-border bg-sage-soft text-sage'
      : 'border-clay-border bg-clay-soft text-clay';
  const accentText = accent === 'sage' ? 'text-sage' : 'text-clay';
  const accentBg = accent === 'sage' ? 'bg-sage' : 'bg-clay';
  const accentSoftBg = accent === 'sage' ? 'bg-sage-soft text-sage' : 'bg-clay-soft text-clay';
  const accentBorderFocus =
    accent === 'sage'
      ? 'border-sage focus-visible:ring-sage/40'
      : 'border-clay focus-visible:ring-clay/40';

  const totalNotes = folders.reduce((sum, f) => sum + f.entries.length, 0);

  return (
    <div className="flex flex-col gap-4">
      <ProfileSwitcher
        activeProfileId={activeProfileId}
        names={profileNames}
        onChange={(pid) => {
          setEditingKey(null);
          setConfirmDeleteKey(null);
          onProfileChange(pid);
        }}
      />

      <header className="flex items-end justify-between gap-3 px-1">
        <div>
          <h2 className="font-display text-2xl font-medium tracking-tight text-ink">
            Notes
          </h2>
          <p className="mt-1 text-xs text-ink-muted">
            {profileNames[activeProfileId]}&rsquo;s habit folders — saved text stays safe even if habits change
          </p>
        </div>

        {totalNotes > 0 && (
          <span
            className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-medium tabular-nums ${accentBadge}`}
          >
            {totalNotes} {totalNotes === 1 ? 'note' : 'notes'}
          </span>
        )}
      </header>

      {folders.length === 0 ? (
        <section
          aria-label="No note folders"
          className="rounded-[var(--radius-card)] border border-dashed border-hairline-strong bg-ivory/70 px-6 py-10 text-center"
        >
          <div
            className={`mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl ${accentSoftBg}`}
          >
            <Folder className="h-5 w-5" aria-hidden="true" />
          </div>
          <h3 className="font-display text-lg font-medium text-ink">
            No note folders yet
          </h3>
          <p className="mx-auto mt-1.5 max-w-xs text-sm leading-relaxed text-ink-muted">
            Turn on &ldquo;Include text / topic field&rdquo; for any habit in Settings to start a folder here.
          </p>
          <Link
            to="/settings"
            className={`mt-4 inline-flex rounded-lg border px-3.5 py-2 text-xs font-medium ${accentBadge}`}
          >
            Manage Habits
          </Link>
        </section>
      ) : (
        <div className="flex flex-col gap-3" aria-label="Note folders">
          {folders.map((folder) => {
            const expanded = isFolderOpen(folder.habitId);
            const newestDate = folder.entries[0]?.dateKey;

            return (
              <section
                key={folder.habitId}
                aria-label={`${folder.label} folder`}
                className="overflow-hidden rounded-[var(--radius-card)] border border-hairline bg-ivory shadow-[var(--shadow-card)]"
              >
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => toggleFolder(folder.habitId)}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-sand/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink/25 focus-visible:outline-none"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        folder.status === 'active'
                          ? accentSoftBg
                          : 'bg-sand text-ink-muted'
                      }`}
                    >
                      {expanded ? (
                        <FolderOpen className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Folder className="h-4 w-4" aria-hidden="true" />
                      )}
                    </span>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-[15px] font-medium text-ink">
                          {folder.label}
                        </span>
                        {folder.status !== 'active' && (
                          <span className="rounded-full border border-hairline-strong bg-sand/70 px-2 py-0.5 text-[10px] font-medium text-ink-muted">
                            {STATUS_BADGE_LABEL[folder.status]}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-ink-subtle tabular-nums">
                        {folder.entries.length}{' '}
                        {folder.entries.length === 1 ? 'entry' : 'entries'}
                        {newestDate ? ` · newest ${formatTopicDate(newestDate)}` : ''}
                      </p>
                    </div>
                  </div>

                  {expanded ? (
                    <ChevronDown
                      className="h-4 w-4 shrink-0 text-ink-muted"
                      aria-hidden="true"
                    />
                  ) : (
                    <ChevronRight
                      className="h-4 w-4 shrink-0 text-ink-muted"
                      aria-hidden="true"
                    />
                  )}
                </button>

                {expanded && (
                  <div className="border-t border-hairline/80 bg-linen/45 px-3 py-3 sm:px-4">
                    {folder.entries.length === 0 ? (
                      <p className="py-3 text-center text-xs text-ink-muted">
                        No notes recorded in this folder yet.
                      </p>
                    ) : (
                      <ul
                        aria-label={`Entries in ${folder.label}`}
                        className="flex flex-col gap-2"
                      >
                        {folder.entries.map((entry) => {
                          const rowKey = `${entry.profileId}:${entry.habitId}:${entry.dateKey}`;
                          const isEditing = editingKey === rowKey;
                          const isConfirmingDelete = confirmDeleteKey === rowKey;

                          return (
                            <li
                              key={rowKey}
                              className="rounded-xl border border-hairline bg-ivory px-3.5 py-3"
                            >
                              <div className="mb-1 flex items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onOpenDate(entry.profileId, entry.dateKey)
                                    }
                                    aria-label={`Open ${formatTopicDate(entry.dateKey)} in Today view`}
                                    className={`group -my-1 inline-flex cursor-pointer items-center gap-1 rounded py-1 pr-1 text-xs font-medium tabular-nums hover:underline focus-visible:outline-none ${accentText}`}
                                  >
                                    <span>{formatTopicDate(entry.dateKey)}</span>
                                    <ArrowUpRight
                                      className="h-3.5 w-3.5 opacity-70"
                                      aria-hidden="true"
                                    />
                                  </button>

                                  {typeof entry.value === 'number' &&
                                    typeof entry.target === 'number' && (
                                      <span className="rounded-full border border-hairline bg-sand/70 px-2 py-0.5 text-[10px] font-medium text-ink-muted tabular-nums">
                                        {formatNumber(entry.value)} /{' '}
                                        {formatNumber(entry.target)}
                                        {entry.unit ? ` ${entry.unit}` : ''}
                                      </span>
                                    )}
                                </div>

                                {!isEditing && !isConfirmingDelete && (
                                  <div className="flex items-center gap-0.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setConfirmDeleteKey(null);
                                        setEditingKey(rowKey);
                                        setDraftTopic(entry.topic);
                                        setEditError(null);
                                      }}
                                      aria-label={`Edit note for ${folder.label} on ${formatTopicDate(entry.dateKey)}`}
                                      className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-sand hover:text-ink sm:h-8 sm:w-8"
                                    >
                                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingKey(null);
                                        setConfirmDeleteKey(rowKey);
                                      }}
                                      aria-label={`Delete note for ${folder.label} on ${formatTopicDate(entry.dateKey)}`}
                                      className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-danger-soft hover:text-danger sm:h-8 sm:w-8"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                  </div>
                                )}
                              </div>

                              {isEditing ? (
                                <form
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    const trimmed = draftTopic.trim();
                                    if (!trimmed) {
                                      setEditError(
                                        'Enter text, or use Delete to remove this note.',
                                      );
                                      return;
                                    }
                                    onEditTopic(
                                      entry.profileId,
                                      entry.habitId,
                                      entry.dateKey,
                                      trimmed,
                                    );
                                    setEditingKey(null);
                                    setDraftTopic('');
                                    setEditError(null);
                                  }}
                                  className="flex flex-col gap-2"
                                >
                                  <input
                                    type="text"
                                    value={draftTopic}
                                    onChange={(e) => {
                                      setDraftTopic(e.target.value);
                                      if (editError) setEditError(null);
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Escape') {
                                        setEditingKey(null);
                                        setEditError(null);
                                      }
                                    }}
                                    autoFocus
                                    autoComplete="off"
                                    className={`min-h-[42px] w-full rounded-lg border bg-ivory px-3 py-2 text-sm text-ink focus:outline-none focus-visible:ring-2 ${accentBorderFocus}`}
                                  />
                                  {editError && (
                                    <p role="alert" className="text-xs text-danger">
                                      {editError}
                                    </p>
                                  )}
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="submit"
                                      className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium text-ivory ${accentBg}`}
                                    >
                                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingKey(null);
                                        setEditError(null);
                                      }}
                                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-hairline-strong bg-ivory px-3 py-1.5 text-xs font-medium text-ink-muted hover:bg-sand hover:text-ink"
                                    >
                                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                                      Cancel
                                    </button>
                                  </div>
                                </form>
                              ) : (
                                <p className="text-sm leading-snug font-medium text-ink break-words">
                                  {entry.topic}
                                </p>
                              )}

                              {isConfirmingDelete && (
                                <div
                                  role="alertdialog"
                                  aria-label="Confirm deleting note"
                                  className="mt-2.5 rounded-lg border border-hairline-strong bg-sand/50 p-3 text-xs text-ink"
                                >
                                  <p>
                                    Remove{' '}
                                    <strong>&ldquo;{entry.topic}&rdquo;</strong> from{' '}
                                    {formatTopicDate(entry.dateKey)}?
                                  </p>
                                  <div className="mt-2 flex flex-wrap gap-2">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setConfirmDeleteKey(null);
                                        onDeleteTopic(
                                          entry.profileId,
                                          entry.habitId,
                                          entry.dateKey,
                                          true,
                                        );
                                      }}
                                      className="cursor-pointer rounded-lg border border-hairline-strong bg-ivory px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-sand"
                                    >
                                      Remove note only
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setConfirmDeleteKey(null);
                                        onDeleteTopic(
                                          entry.profileId,
                                          entry.habitId,
                                          entry.dateKey,
                                          false,
                                        );
                                      }}
                                      className="cursor-pointer rounded-lg bg-danger px-2.5 py-1.5 text-xs font-medium text-ivory"
                                    >
                                      Remove &amp; clear day
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteKey(null)}
                                      className="cursor-pointer px-2 py-1.5 text-xs text-ink-muted hover:text-ink"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

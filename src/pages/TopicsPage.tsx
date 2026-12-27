import { useMemo, useState } from 'react';
import { BookOpen, Pencil, Trash2, Check, X, ArrowUpRight } from 'lucide-react';
import { getTopicHabitRef } from '../config/habits';
import { formatTopicDate } from '../lib/dates';
import { getTopicsStudied } from '../lib/topics';
import type { ProfileId, TrackerDataV1 } from '../types/storage';

interface TopicsPageProps {
  data: TrackerDataV1;
  onEditTopic: (dateKey: string, nextTopic: string) => void;
  onDeleteTopic: (dateKey: string, keepCompleted: boolean) => void;
  onOpenDate: (profileId: ProfileId, dateKey: string) => void;
}

export function TopicsPage({
  data,
  onEditTopic,
  onDeleteTopic,
  onOpenDate,
}: TopicsPageProps) {
  const { profileId } = getTopicHabitRef();
  const profileName = data.profiles[profileId].name;

  const topics = useMemo(() => getTopicsStudied(data), [data]);

  const [editingDate, setEditingDate] = useState<string | null>(null);
  const [draftTopic, setDraftTopic] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [confirmDeleteDate, setConfirmDeleteDate] = useState<string | null>(null);

  const startEditing = (dateKey: string, currentTopic: string) => {
    setConfirmDeleteDate(null);
    setEditingDate(dateKey);
    setDraftTopic(currentTopic);
    setEditError(null);
  };

  const cancelEditing = () => {
    setEditingDate(null);
    setDraftTopic('');
    setEditError(null);
  };

  const saveEdit = (dateKey: string) => {
    const trimmed = draftTopic.trim();
    if (trimmed.length === 0) {
      setEditError('Enter a topic name, or use Delete to remove this entry.');
      return;
    }
    onEditTopic(dateKey, trimmed);
    cancelEditing();
  };

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-end justify-between gap-3 px-1">
        <div>
          <h2 className="font-display text-2xl font-medium tracking-tight text-ink">
            Topics Studied
          </h2>
          <p className="mt-1 text-xs text-ink-muted">
            {profileName}&rsquo;s recorded research and statistics topics, newest first
          </p>
        </div>

        {topics.length > 0 && (
          <span className="shrink-0 rounded-full border border-clay-border bg-clay-soft px-2.5 py-1 text-xs font-medium text-clay tabular-nums">
            {topics.length} {topics.length === 1 ? 'entry' : 'entries'}
          </span>
        )}
      </header>

      {topics.length === 0 ? (
        <section
          aria-label="No topics recorded"
          className="rounded-[var(--radius-card)] border border-dashed border-hairline-strong bg-ivory/70 px-6 py-10 text-center"
        >
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-clay-soft text-clay">
            <BookOpen className="h-5 w-5" aria-hidden="true" />
          </div>
          <h3 className="font-display text-lg font-medium text-ink">
            No topics recorded yet
          </h3>
          <p className="mx-auto mt-1.5 max-w-xs text-sm leading-relaxed text-ink-muted">
            When a topic is entered under Research and statistics study for{' '}
            {profileName}, it will appear here with its study date.
          </p>
        </section>
      ) : (
        <ul aria-label="Recorded study topics" className="flex flex-col gap-2.5">
          {topics.map((entry) => {
            const isEditing = editingDate === entry.dateKey;
            const isConfirmingDelete = confirmDeleteDate === entry.dateKey;

            return (
              <li
                key={entry.dateKey}
                className="rounded-[var(--radius-card)] border border-hairline bg-ivory px-4 py-3.5 shadow-[var(--shadow-card)] transition-colors"
              >
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenDate(profileId, entry.dateKey)}
                    className="group -my-1.5 inline-flex cursor-pointer items-center gap-1 rounded-md py-1.5 pr-1 text-xs font-medium text-clay tabular-nums hover:underline focus-visible:ring-2 focus-visible:ring-clay/40 focus-visible:outline-none"
                    aria-label={`Open ${formatTopicDate(entry.dateKey)} in Today view`}
                  >
                    <span>{formatTopicDate(entry.dateKey)}</span>
                    <ArrowUpRight
                      className="h-3.5 w-3.5 opacity-70 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                      aria-hidden="true"
                    />
                  </button>

                  {!isEditing && !isConfirmingDelete && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => startEditing(entry.dateKey, entry.topic)}
                        aria-label={`Edit topic for ${formatTopicDate(entry.dateKey)}`}
                        className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-sand hover:text-ink focus-visible:ring-2 focus-visible:ring-ink/30 focus-visible:outline-none sm:h-8 sm:w-8"
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingDate(null);
                          setConfirmDeleteDate(entry.dateKey);
                        }}
                        aria-label={`Delete topic for ${formatTopicDate(entry.dateKey)}`}
                        className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-danger-soft hover:text-danger focus-visible:ring-2 focus-visible:ring-danger/40 focus-visible:outline-none sm:h-8 sm:w-8"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>

                {isEditing ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      saveEdit(entry.dateKey);
                    }}
                    className="flex flex-col gap-2"
                  >
                    <input
                      type="text"
                      aria-label={`Edit topic text for ${formatTopicDate(entry.dateKey)}`}
                      value={draftTopic}
                      onChange={(e) => {
                        setDraftTopic(e.target.value);
                        if (editError) setEditError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          cancelEditing();
                        }
                      }}
                      autoFocus
                      autoComplete="off"
                      className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-clay bg-ivory px-3 py-2 text-sm text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-clay/40"
                    />
                    {editError && (
                      <p role="alert" className="text-xs text-danger">
                        {editError}
                      </p>
                    )}
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-clay px-3 py-1.5 text-xs font-medium text-ivory transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-clay/40 focus-visible:outline-none"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={cancelEditing}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-hairline-strong bg-ivory px-3 py-1.5 text-xs font-medium text-ink-muted transition-colors hover:bg-sand hover:text-ink focus-visible:ring-2 focus-visible:ring-ink/30 focus-visible:outline-none"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <p className="text-[15px] leading-snug font-medium text-ink break-words">
                    {entry.topic}
                  </p>
                )}

                {isConfirmingDelete && (
                  <div
                    role="alertdialog"
                    aria-label="Confirm deleting topic"
                    className="mt-3 rounded-[var(--radius-control)] border border-clay-border bg-clay-soft/45 p-3 text-xs text-ink"
                  >
                    <p className="leading-relaxed">
                      Remove <strong className="font-semibold">&ldquo;{entry.topic}&rdquo;</strong>{' '}
                      from {formatTopicDate(entry.dateKey)}?
                    </p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteDate(null);
                          onDeleteTopic(entry.dateKey, true);
                        }}
                        className="cursor-pointer rounded-lg border border-hairline-strong bg-ivory px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-sand focus-visible:ring-2 focus-visible:ring-ink/30 focus-visible:outline-none"
                      >
                        Remove topic only
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteDate(null);
                          onDeleteTopic(entry.dateKey, false);
                        }}
                        className="cursor-pointer rounded-lg bg-danger px-3 py-1.5 text-xs font-medium text-ivory transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-danger/40 focus-visible:outline-none"
                      >
                        Remove &amp; uncheck day
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteDate(null)}
                        className="cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:text-ink focus-visible:ring-2 focus-visible:ring-ink/30 focus-visible:outline-none"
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
  );
}

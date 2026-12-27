import { useEffect, useId, useState } from 'react';
import { Check } from 'lucide-react';
import type { HabitDefinition } from '../config/habits';
import type { DailyHabitState, ProfileAccent } from '../types/storage';

interface HabitCardProps {
  habit: HabitDefinition;
  state: DailyHabitState | undefined;
  accent: ProfileAccent;
  onToggle: (completed: boolean) => void;
  onTopicChange?: (topic: string, options?: { immediate?: boolean }) => void;
}

export function HabitCard({
  habit,
  state,
  accent,
  onToggle,
  onTopicChange,
}: HabitCardProps) {
  const checkboxId = useId();
  const topicInputId = useId();

  const completed = Boolean(state?.completed);
  const savedTopic = state?.topic ?? '';

  const [draftTopic, setDraftTopic] = useState(savedTopic);
  const [confirmUncheckOpen, setConfirmUncheckOpen] = useState(false);

  // Sync draft when switching profile, date, or restoring via undo/import.
  useEffect(() => {
    setDraftTopic(savedTopic);
    setConfirmUncheckOpen(false);
  }, [savedTopic, habit.id]);

  const checkedBoxClass =
    accent === 'sage'
      ? 'border-sage bg-sage text-ivory'
      : 'border-clay bg-clay text-ivory';

  const cardAccentClass =
    completed
      ? accent === 'sage'
        ? 'border-sage-border bg-sage-soft/45'
        : 'border-clay-border bg-clay-soft/45'
      : 'border-hairline bg-ivory hover:border-hairline-strong';

  const focusRingClass =
    accent === 'sage'
      ? 'focus-visible:ring-sage/40 focus:border-sage'
      : 'focus-visible:ring-clay/40 focus:border-clay';

  const handleCheckboxChange = (nextChecked: boolean) => {
    if (habit.hasTopic && !nextChecked && draftTopic.trim().length > 0) {
      setConfirmUncheckOpen(true);
      return;
    }
    setConfirmUncheckOpen(false);
    onToggle(nextChecked);
  };

  const handleTopicInputChange = (value: string) => {
    setDraftTopic(value);
    if (confirmUncheckOpen) {
      setConfirmUncheckOpen(false);
    }
    onTopicChange?.(value);
  };

  const handleTopicBlur = () => {
    onTopicChange?.(draftTopic, { immediate: true });
  };

  return (
    <div
      className={[
        'rounded-[var(--radius-card)] border shadow-[var(--shadow-card)] transition-colors duration-150',
        cardAccentClass,
      ].join(' ')}
    >
      <label
        htmlFor={checkboxId}
        className="flex min-h-[64px] cursor-pointer items-center gap-3.5 px-4 py-3.5 select-none"
      >
        <input
          id={checkboxId}
          type="checkbox"
          checked={completed}
          onChange={(e) => handleCheckboxChange(e.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className={[
            'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border-2 transition-all duration-150 peer-focus-visible:ring-2 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-ivory',
            completed
              ? checkedBoxClass
              : 'border-hairline-strong bg-ivory text-transparent',
            accent === 'sage'
              ? 'peer-focus-visible:ring-sage/50'
              : 'peer-focus-visible:ring-clay/50',
          ].join(' ')}
        >
          <Check
            className={[
              'h-4 w-4 stroke-[2.75] transition-transform duration-150',
              completed ? 'scale-100' : 'scale-75',
            ].join(' ')}
          />
        </span>

        <span className="flex min-w-0 flex-1 flex-col">
          <span
            className={[
              'text-[15px] leading-snug font-medium transition-colors duration-150',
              completed ? 'text-ink' : 'text-ink',
            ].join(' ')}
          >
            {habit.label}
          </span>
          <span className="mt-0.5 text-xs leading-snug text-ink-muted">
            {habit.description}
          </span>
        </span>
      </label>

      {habit.hasTopic && (
        <div className="border-t border-hairline/80 px-4 pt-3 pb-3.5">
          <label
            htmlFor={topicInputId}
            className="mb-1.5 block text-xs font-medium text-ink-muted"
          >
            {habit.topicLabel ?? 'Topic studied'}
          </label>
          <input
            id={topicInputId}
            type="text"
            value={draftTopic}
            onChange={(e) => handleTopicInputChange(e.target.value)}
            onBlur={handleTopicBlur}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.currentTarget.blur();
              }
            }}
            placeholder={habit.topicPlaceholder ?? ''}
            autoComplete="off"
            className={[
              'min-h-[44px] w-full rounded-[var(--radius-control)] border border-hairline-strong bg-ivory px-3 py-2 text-sm text-ink placeholder:text-ink-subtle focus:outline-none focus-visible:ring-2',
              focusRingClass,
            ].join(' ')}
          />

          {confirmUncheckOpen && (
            <div
              role="alertdialog"
              aria-label="Confirm removing topic"
              className="mt-3 rounded-[var(--radius-control)] border border-clay-border bg-ivory p-3 text-xs text-ink"
            >
              <p className="leading-relaxed">
                Unchecking this will remove the saved topic{' '}
                <strong className="font-semibold">&ldquo;{draftTopic.trim()}&rdquo;</strong>{' '}
                for this date.
              </p>
              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmUncheckOpen(false);
                    setDraftTopic('');
                    onToggle(false);
                  }}
                  className="cursor-pointer rounded-lg bg-danger px-3 py-1.5 text-xs font-medium text-ivory transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-danger/40 focus-visible:outline-none"
                >
                  Uncheck &amp; remove
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmUncheckOpen(false)}
                  className="cursor-pointer rounded-lg border border-hairline-strong bg-ivory px-3 py-1.5 text-xs font-medium text-ink-muted transition-colors hover:bg-sand hover:text-ink focus-visible:ring-2 focus-visible:ring-ink/30 focus-visible:outline-none"
                >
                  Keep it
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

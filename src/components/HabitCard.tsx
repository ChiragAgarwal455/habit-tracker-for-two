import { useEffect, useId, useState } from 'react';
import { Check, Minus, Plus } from 'lucide-react';
import {
  formatHabitValue,
  getCardFillColor,
  getHabitProgress,
  isHabitMet,
} from '../lib/progress';
import type { DailyHabitState, HabitConfig, ProfileAccent } from '../types/storage';

interface HabitCardProps {
  habit: HabitConfig;
  state: DailyHabitState | undefined;
  accent: ProfileAccent;
  onToggle: (completed: boolean) => void;
  onValueChange?: (value: number, options?: { immediate?: boolean }) => void;
  onTopicChange?: (topic: string, options?: { immediate?: boolean }) => void;
}

export function HabitCard({
  habit,
  state,
  accent,
  onToggle,
  onValueChange,
  onTopicChange,
}: HabitCardProps) {
  const checkboxId = useId();
  const topicInputId = useId();
  const numberInputId = useId();
  const sliderId = useId();

  const isTarget = habit.mode === 'target';
  const target = habit.target && habit.target > 0 ? habit.target : 1;
  const step = habit.step && habit.step > 0 ? habit.step : 1;

  const savedValue =
    typeof state?.value === 'number' && Number.isFinite(state.value) ? state.value : 0;
  const savedTopic = state?.topic ?? '';

  const [draftValue, setDraftValue] = useState<string>(savedValue > 0 ? String(savedValue) : '');
  const [draftTopic, setDraftTopic] = useState(savedTopic);
  const [confirmUncheckOpen, setConfirmUncheckOpen] = useState(false);

  useEffect(() => {
    setDraftValue(savedValue > 0 ? String(savedValue) : '');
  }, [savedValue, habit.id]);

  useEffect(() => {
    setDraftTopic(savedTopic);
    setConfirmUncheckOpen(false);
  }, [savedTopic, habit.id]);

  const numericForDisplay =
    draftValue === '' ? savedValue : Math.max(0, Number(draftValue) || 0);
  const effectiveState: DailyHabitState | undefined = isTarget
    ? { completed: numericForDisplay > 0, value: numericForDisplay, topic: draftTopic }
    : state;

  const met = isHabitMet(habit, effectiveState);
  const progress = getHabitProgress(habit, effectiveState);
  const progressPct = Math.round(progress * 100);

  const checkedBoxClass =
    accent === 'sage'
      ? 'border-sage bg-sage text-ivory'
      : 'border-clay bg-clay text-ivory';

  const borderClass = met
    ? accent === 'sage'
      ? 'border-sage-border'
      : 'border-clay-border'
    : 'border-hairline hover:border-hairline-strong';

  const accentHex = accent === 'sage' ? '#3f6b5b' : '#a65d46';
  const fillTint = getCardFillColor(progress, accent);
  const partialPillClass =
    accent === 'sage'
      ? 'border-sage-border bg-sage-soft text-sage'
      : 'border-clay-border bg-clay-soft text-clay';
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
    if (isTarget) {
      setDraftValue(nextChecked ? String(target) : '');
    }
    onToggle(nextChecked);
  };

  const commitNumericValue = (nextVal: number, immediate = false) => {
    const clean = Math.max(0, Math.round(nextVal * 100) / 100);
    setDraftValue(clean > 0 ? String(clean) : '');
    if (confirmUncheckOpen) setConfirmUncheckOpen(false);
    onValueChange?.(clean, { immediate });
  };

  const handleTopicInputChange = (value: string) => {
    setDraftTopic(value);
    if (confirmUncheckOpen) setConfirmUncheckOpen(false);
    onTopicChange?.(value);
  };

  return (
    <div
      className={[
        'relative overflow-hidden rounded-[var(--radius-card)] border bg-ivory shadow-[var(--shadow-card)] transition-colors duration-150',
        borderClass,
      ].join(' ')}
    >
      {/* Subtle proportional background wash (shows exact partial fill like 1,800/2,000 = 90%) */}
      {progress > 0 && (
        <div
          aria-hidden="true"
          style={{
            width: `${progressPct}%`,
            backgroundColor: fillTint,
          }}
          className="pointer-events-none absolute inset-y-0 left-0 transition-all duration-200 ease-out"
        />
      )}

      <div className="relative z-10">
        <label
          htmlFor={checkboxId}
          className="flex min-h-[64px] cursor-pointer items-center gap-3.5 px-4 py-3.5 select-none"
        >
          <input
            id={checkboxId}
            type="checkbox"
            checked={met}
            onChange={(e) => handleCheckboxChange(e.target.checked)}
            className="peer sr-only"
          />
          <span
            aria-hidden="true"
            className={[
              'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border-2 transition-all duration-150 peer-focus-visible:ring-2 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-ivory',
              met
                ? checkedBoxClass
                : 'border-hairline-strong bg-ivory/90 text-transparent',
              accent === 'sage'
                ? 'peer-focus-visible:ring-sage/50'
                : 'peer-focus-visible:ring-clay/50',
            ].join(' ')}
          >
            <Check
              className={[
                'h-4 w-4 stroke-[2.75] transition-transform duration-150',
                met ? 'scale-100' : 'scale-75',
              ].join(' ')}
            />
          </span>

          <span className="flex min-w-0 flex-1 flex-col">
            <span className="flex items-center gap-2">
              <span className="truncate text-[15px] leading-snug font-medium text-ink">
                {habit.label}
              </span>
              {isTarget && numericForDisplay > 0 && numericForDisplay < target && (
                <span
                  className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold tabular-nums ${partialPillClass}`}
                >
                  {progressPct}%
                </span>
              )}
            </span>
            {habit.description && (
              <span className="mt-0.5 text-xs leading-snug text-ink-muted">
                {habit.description}
              </span>
            )}
          </span>
        </label>

        {isTarget && (
          <div className="border-t border-hairline/70 px-4 pt-3 pb-3.5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <label
                htmlFor={sliderId}
                className="text-xs font-medium text-ink-muted tabular-nums"
              >
                {formatHabitValue(habit, numericForDisplay)}
              </label>
              <span className="text-[11px] font-medium text-ink-subtle tabular-nums">
                {progressPct}%
              </span>
            </div>

            <input
              id={sliderId}
              type="range"
              min={0}
              max={target}
              step={step}
              value={Math.min(target, numericForDisplay)}
              aria-label={`${habit.label} slider`}
              style={{ accentColor: accentHex }}
              onChange={(e) => commitNumericValue(Number(e.target.value), false)}
              onPointerUp={(e) =>
                commitNumericValue(Number((e.target as HTMLInputElement).value), true)
              }
              onBlur={(e) => commitNumericValue(Number(e.target.value), true)}
              className="mb-2.5 h-2 w-full cursor-pointer appearance-none rounded-full bg-sand"
            />

            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label={`Decrease ${habit.label} by ${step}`}
                onClick={() => commitNumericValue(Math.max(0, numericForDisplay - step), true)}
                className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-hairline-strong bg-ivory text-ink-muted transition-colors hover:bg-sand hover:text-ink focus-visible:ring-2 focus-visible:ring-ink/30 focus-visible:outline-none"
              >
                <Minus className="h-4 w-4" aria-hidden="true" />
              </button>

              <div className="relative flex-1">
                <label htmlFor={numberInputId} className="sr-only">
                  {habit.label} value
                </label>
                <input
                  id={numberInputId}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  value={draftValue}
                  placeholder="0"
                  onChange={(e) => {
                    const raw = e.target.value;
                    setDraftValue(raw);
                    if (raw === '') {
                      onValueChange?.(0);
                      return;
                    }
                    const parsed = Number(raw);
                    if (Number.isFinite(parsed) && parsed >= 0) {
                      onValueChange?.(parsed);
                    }
                  }}
                  onBlur={() => {
                    const parsed = draftValue === '' ? 0 : Math.max(0, Number(draftValue) || 0);
                    commitNumericValue(parsed, true);
                  }}
                  className={[
                    'min-h-[40px] w-full rounded-lg border border-hairline-strong bg-ivory px-3 py-1.5 text-center text-sm font-medium text-ink tabular-nums placeholder:text-ink-subtle focus:outline-none focus-visible:ring-2',
                    focusRingClass,
                  ].join(' ')}
                />
              </div>

              <button
                type="button"
                aria-label={`Increase ${habit.label} by ${step}`}
                onClick={() => commitNumericValue(numericForDisplay + step, true)}
                className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-hairline-strong bg-ivory text-ink-muted transition-colors hover:bg-sand hover:text-ink focus-visible:ring-2 focus-visible:ring-ink/30 focus-visible:outline-none"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {habit.hasTopic && (
          <div className="border-t border-hairline/70 px-4 pt-3 pb-3.5">
            <label
              htmlFor={topicInputId}
              className="mb-1.5 block text-xs font-medium text-ink-muted"
            >
              {habit.topicLabel ?? 'Note / topic'}
            </label>
            <input
              id={topicInputId}
              type="text"
              value={draftTopic}
              onChange={(e) => handleTopicInputChange(e.target.value)}
              onBlur={() => onTopicChange?.(draftTopic, { immediate: true })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.currentTarget.blur();
                }
              }}
              placeholder={habit.topicPlaceholder ?? 'Optional single note or topic'}
              autoComplete="off"
              className={[
                'min-h-[44px] w-full rounded-[var(--radius-control)] border border-hairline-strong bg-ivory px-3 py-2 text-sm text-ink placeholder:text-ink-subtle focus:outline-none focus-visible:ring-2',
                focusRingClass,
              ].join(' ')}
            />
          </div>
        )}

        {confirmUncheckOpen && (
          <div
            role="alertdialog"
            aria-label="Confirm removing note"
            className="mx-4 mb-3.5 rounded-[var(--radius-control)] border border-clay-border bg-ivory p-3 text-xs text-ink"
          >
            <p className="leading-relaxed">
              Unchecking this will remove the saved note{' '}
              <strong className="font-semibold">&ldquo;{draftTopic.trim()}&rdquo;</strong>{' '}
              for this date.
            </p>
            <div className="mt-2.5 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmUncheckOpen(false);
                  setDraftTopic('');
                  if (isTarget) setDraftValue('');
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
    </div>
  );
}

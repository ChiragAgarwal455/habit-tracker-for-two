import { ChevronLeft, ChevronRight, CalendarDays } from 'lucide-react';
import {
  formatDisplayDate,
  getTodayLocal,
  isValidDateKey,
  shiftDateKey,
} from '../lib/dates';

interface DateStepperProps {
  dateKey: string;
  onChange: (nextDateKey: string) => void;
  accent: 'sage' | 'clay';
}

export function DateStepper({ dateKey, onChange, accent }: DateStepperProps) {
  const todayKey = getTodayLocal();
  const isToday = dateKey === todayKey;
  const isYesterday = dateKey === shiftDateKey(todayKey, -1);
  const canStepForward = dateKey < todayKey;

  const badgeClass =
    accent === 'sage'
      ? 'bg-sage-soft text-sage border-sage-border'
      : 'bg-clay-soft text-clay border-clay-border';

  const contextLabel = isToday ? 'Today' : isYesterday ? 'Yesterday' : 'Past day';

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2 rounded-[var(--radius-card)] border border-hairline bg-ivory px-2 py-2 shadow-[var(--shadow-card)]">
        <button
          type="button"
          onClick={() => onChange(shiftDateKey(dateKey, -1))}
          aria-label="Previous day"
          className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-sand hover:text-ink focus-visible:ring-2 focus-visible:ring-ink/30 focus-visible:outline-none"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="relative flex min-w-0 flex-1 flex-col items-center justify-center px-1">
          <div className="flex items-center gap-2">
            <span className="font-display text-lg font-medium tracking-tight text-ink tabular-nums sm:text-xl">
              {formatDisplayDate(dateKey)}
            </span>
          </div>
          <label className="relative mt-0.5 inline-flex cursor-pointer items-center gap-1 text-xs text-ink-muted hover:text-ink">
            <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{contextLabel}</span>
            <input
              type="date"
              aria-label="Choose date"
              value={dateKey}
              max={todayKey}
              onChange={(e) => {
                const value = e.target.value;
                if (isValidDateKey(value) && value <= todayKey) {
                  onChange(value);
                }
              }}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
          </label>
        </div>

        <button
          type="button"
          onClick={() => {
            if (canStepForward) {
              onChange(shiftDateKey(dateKey, 1));
            }
          }}
          disabled={!canStepForward}
          aria-label="Next day"
          className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-sand hover:text-ink focus-visible:ring-2 focus-visible:ring-ink/30 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-ink-muted"
        >
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {!isToday && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => onChange(todayKey)}
            className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-opacity hover:opacity-85 focus-visible:ring-2 focus-visible:ring-ink/30 focus-visible:outline-none ${badgeClass}`}
          >
            Jump back to Today
          </button>
        </div>
      )}
    </div>
  );
}

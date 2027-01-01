import { Star, CalendarCheck, CheckCircle2 } from 'lucide-react';
import type { ProfileSummary } from '../lib/consistency';
import type { ProfileAccent } from '../types/storage';

interface ProfileSummaryStripProps {
  summary: ProfileSummary;
  accent: ProfileAccent;
}

export function ProfileSummaryStrip({
  summary,
  accent,
}: ProfileSummaryStripProps) {
  const accentText = accent === 'sage' ? 'text-sage' : 'text-clay';

  return (
    <section
      aria-label="Profile monthly summary"
      className="grid grid-cols-2 gap-2.5 sm:grid-cols-4"
    >
      <div className="rounded-[var(--radius-card)] border border-hairline bg-ivory px-3.5 py-3 shadow-[var(--shadow-card)]">
        <div className="flex items-center gap-1.5">
          <span aria-hidden="true" className="text-sm leading-none">
            🔥
          </span>
          <span className="text-[10px] font-semibold tracking-wider text-ink-subtle uppercase">
            Live streak
          </span>
        </div>
        <p className="mt-1.5 font-display text-2xl font-medium text-ink tabular-nums">
          {summary.liveStreak}
        </p>
        <p className="mt-0.5 text-[11px] text-ink-muted tabular-nums">
          {summary.bestStreak > 0
            ? `best ${summary.bestStreak}d${summary.usedGraceDay ? ' · grace' : ''}`
            : '1-day grace'}
        </p>
      </div>

      <div className="rounded-[var(--radius-card)] border border-hairline bg-ivory px-3.5 py-3 shadow-[var(--shadow-card)]">
        <div className="flex items-center gap-1.5">
          <CheckCircle2 className={`h-3.5 w-3.5 ${accentText}`} aria-hidden="true" />
          <span className="text-[10px] font-semibold tracking-wider text-ink-subtle uppercase">
            Month
          </span>
        </div>
        <p className="mt-1.5 font-display text-2xl font-medium text-ink tabular-nums">
          {summary.monthPercent}%
        </p>
        <p className="mt-0.5 text-[11px] text-ink-muted tabular-nums">
          {summary.monthTicks}/{summary.monthPossibleTicks} met
        </p>
      </div>

      <div className="rounded-[var(--radius-card)] border border-hairline bg-ivory px-3.5 py-3 shadow-[var(--shadow-card)]">
        <div className="flex items-center gap-1.5">
          <CalendarCheck className={`h-3.5 w-3.5 ${accentText}`} aria-hidden="true" />
          <span className="text-[10px] font-semibold tracking-wider text-ink-subtle uppercase">
            Days active
          </span>
        </div>
        <p className="mt-1.5 font-display text-2xl font-medium text-ink tabular-nums">
          {summary.monthDaysLogged}
        </p>
        <p className="mt-0.5 text-[11px] text-ink-muted tabular-nums">
          of {summary.monthDaysElapsed} days
        </p>
      </div>

      <div className="rounded-[var(--radius-card)] border border-hairline bg-ivory px-3.5 py-3 shadow-[var(--shadow-card)]">
        <div className="flex items-center gap-1.5">
          <Star className={`h-3.5 w-3.5 ${accentText}`} aria-hidden="true" />
          <span className="text-[10px] font-semibold tracking-wider text-ink-subtle uppercase">
            Perfect days
          </span>
        </div>
        <p className="mt-1.5 font-display text-2xl font-medium text-ink tabular-nums">
          {summary.monthPerfectDays}
        </p>
        <p className="mt-0.5 text-[11px] text-ink-muted tabular-nums">
          {summary.activeHabitCount > 0
            ? `all ${summary.activeHabitCount} done`
            : 'no habits'}
        </p>
      </div>
    </section>
  );
}

import { useMemo } from 'react';
import { ChevronLeft, ChevronRight, Sparkles, Star } from 'lucide-react';
import { computeTogetherSummary } from '../lib/consistency';
import { formatDisplayDate, formatMonthHeading, shiftMonth } from '../lib/dates';
import { getIntensityColor } from '../lib/progress';
import type { ProfileId, TrackerDataV2 } from '../types/storage';

interface TogetherViewProps {
  data: TrackerDataV2;
  viewMonth: { year: number; monthIndex: number };
  todayMonth: { year: number; monthIndex: number };
  todayKey: string;
  onChangeMonth: (next: { year: number; monthIndex: number }) => void;
  onOpenProfileHistory: (profileId: ProfileId) => void;
}

export function TogetherView({
  data,
  viewMonth,
  todayMonth,
  todayKey,
  onChangeMonth,
  onOpenProfileHistory,
}: TogetherViewProps) {
  const summary = useMemo(
    () =>
      computeTogetherSummary(data, viewMonth.year, viewMonth.monthIndex, todayKey),
    [data, viewMonth.year, viewMonth.monthIndex, todayKey],
  );

  const isCurrentMonth =
    viewMonth.year === todayMonth.year &&
    viewMonth.monthIndex === todayMonth.monthIndex;

  const canGoNext =
    viewMonth.year < todayMonth.year ||
    (viewMonth.year === todayMonth.year &&
      viewMonth.monthIndex < todayMonth.monthIndex);

  const primaryName = data.profiles.primary.name;
  const partnerName = data.profiles.partner.name;

  const startLabel =
    summary.alignedDays30.length > 0
      ? formatDisplayDate(summary.alignedDays30[0].dateKey).replace(/^[A-Za-z]+,\s*/, '')
      : '';
  const endLabel =
    summary.alignedDays30.length > 0
      ? formatDisplayDate(
          summary.alignedDays30[summary.alignedDays30.length - 1].dateKey,
        ).replace(/^[A-Za-z]+,\s*/, '')
      : '';

  return (
    <div className="flex flex-col gap-4" aria-label="Shared overview for both profiles">
      {/* Month selector */}
      <div className="flex items-center justify-between gap-2 rounded-[var(--radius-card)] border border-hairline bg-ivory px-2 py-2 shadow-[var(--shadow-card)]">
        <button
          type="button"
          onClick={() =>
            onChangeMonth(shiftMonth(viewMonth.year, viewMonth.monthIndex, -1))
          }
          aria-label="Previous month"
          className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-sand hover:text-ink focus-visible:ring-2 focus-visible:ring-ink/30 focus-visible:outline-none"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="flex flex-col items-center">
          <h2 className="font-display text-lg font-medium tracking-tight text-ink sm:text-xl">
            {formatMonthHeading(viewMonth.year, viewMonth.monthIndex)}
          </h2>
          {!isCurrentMonth && (
            <button
              type="button"
              onClick={() => onChangeMonth(todayMonth)}
              className="mt-1 cursor-pointer rounded-full border border-hairline-strong bg-sand px-2.5 py-0.5 text-[11px] font-medium text-ink-muted hover:text-ink"
            >
              Back to this month
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            if (canGoNext) {
              onChangeMonth(shiftMonth(viewMonth.year, viewMonth.monthIndex, 1));
            }
          }}
          disabled={!canGoNext}
          aria-label="Next month"
          className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-sand hover:text-ink focus-visible:ring-2 focus-visible:ring-ink/30 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-30"
        >
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {/* 2x2 Shared KPI Grid */}
      <section
        aria-label="Shared streaks summary"
        className="grid grid-cols-2 gap-2.5"
      >
        <button
          type="button"
          onClick={() => onOpenProfileHistory('primary')}
          className="cursor-pointer rounded-[var(--radius-card)] border border-sage-border/80 bg-ivory px-4 py-3.5 text-left shadow-[var(--shadow-card)] transition-colors hover:bg-sage-soft/40 focus-visible:ring-2 focus-visible:ring-sage/40 focus-visible:outline-none"
        >
          <div className="flex items-center gap-1.5">
            <span aria-hidden="true" className="text-sm leading-none">
              🔥
            </span>
            <span className="truncate text-[10px] font-semibold tracking-wider text-sage uppercase">
              {primaryName}&rsquo;s streak
            </span>
          </div>
          <p className="mt-1.5 font-display text-3xl font-medium text-ink tabular-nums">
            {summary.primary.liveStreak}
          </p>
          <p className="mt-0.5 text-[11px] text-ink-muted tabular-nums">
            best {summary.primary.bestStreak}d · {summary.primary.monthPercent}% month
          </p>
        </button>

        <button
          type="button"
          onClick={() => onOpenProfileHistory('partner')}
          className="cursor-pointer rounded-[var(--radius-card)] border border-clay-border/80 bg-ivory px-4 py-3.5 text-left shadow-[var(--shadow-card)] transition-colors hover:bg-clay-soft/40 focus-visible:ring-2 focus-visible:ring-clay/40 focus-visible:outline-none"
        >
          <div className="flex items-center gap-1.5">
            <span aria-hidden="true" className="text-sm leading-none">
              🔥
            </span>
            <span className="truncate text-[10px] font-semibold tracking-wider text-clay uppercase">
              {partnerName}&rsquo;s streak
            </span>
          </div>
          <p className="mt-1.5 font-display text-3xl font-medium text-ink tabular-nums">
            {summary.partner.liveStreak}
          </p>
          <p className="mt-0.5 text-[11px] text-ink-muted tabular-nums">
            best {summary.partner.bestStreak}d · {summary.partner.monthPercent}% month
          </p>
        </button>

        <div className="rounded-[var(--radius-card)] border border-hairline bg-ivory px-4 py-3.5 shadow-[var(--shadow-card)]">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-warning" aria-hidden="true" />
            <span className="text-[10px] font-semibold tracking-wider text-ink-subtle uppercase">
              Duo streak
            </span>
          </div>
          <p className="mt-1.5 font-display text-3xl font-medium text-ink tabular-nums">
            {summary.duoLiveStreak}
          </p>
          <p className="mt-0.5 text-[11px] text-ink-muted tabular-nums">
            both showed up · best {summary.duoBestStreak}d
          </p>
        </div>

        <div className="rounded-[var(--radius-card)] border border-hairline bg-ivory px-4 py-3.5 shadow-[var(--shadow-card)]">
          <div className="flex items-center gap-1.5">
            <Star className="h-3.5 w-3.5 text-warning" aria-hidden="true" />
            <span className="text-[10px] font-semibold tracking-wider text-ink-subtle uppercase">
              Mutual perfect
            </span>
          </div>
          <p className="mt-1.5 font-display text-3xl font-medium text-ink tabular-nums">
            {summary.mutualPerfectDays}
          </p>
          <p className="mt-0.5 text-[11px] text-ink-muted tabular-nums">
            both met all goals this month
          </p>
        </div>
      </section>

      {/* Aligned 30-day dual heat strips */}
      <section
        aria-label="Aligned 30-day rhythm"
        className="rounded-[var(--radius-card)] border border-hairline bg-ivory p-4 shadow-[var(--shadow-card)]"
      >
        <div className="mb-3">
          <h3 className="font-display text-lg font-medium text-ink">
            Last 30 days together
          </h3>
          <p className="mt-0.5 text-[11px] text-ink-subtle">
            Aligned day-for-day · color depth shows each person&rsquo;s daily progress
          </p>
        </div>

        <div className="flex flex-col gap-2.5">
          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="font-medium text-sage">{primaryName}</span>
              <span className="text-[11px] text-ink-subtle tabular-nums">
                {summary.primary.activeHabitCount}{' '}
                {summary.primary.activeHabitCount === 1 ? 'habit' : 'habits'}
              </span>
            </div>
            <div className="grid grid-cols-15 gap-[3px] sm:grid-cols-30">
              {summary.alignedDays30.map((slot) => (
                <span
                  key={`p-${slot.dateKey}`}
                  title={`${primaryName} · ${formatDisplayDate(slot.dateKey)}: ${Math.round(slot.primaryScore * 100)}% (${slot.primaryMet}/${slot.primaryTotal})`}
                  style={getIntensityColor(slot.primaryScore, 'sage')}
                  className="aspect-square w-full rounded-[3px] border"
                />
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="font-medium text-clay">{partnerName}</span>
              <span className="text-[11px] text-ink-subtle tabular-nums">
                {summary.partner.activeHabitCount}{' '}
                {summary.partner.activeHabitCount === 1 ? 'habit' : 'habits'}
              </span>
            </div>
            <div className="grid grid-cols-15 gap-[3px] sm:grid-cols-30">
              {summary.alignedDays30.map((slot) => (
                <span
                  key={`h-${slot.dateKey}`}
                  title={`${partnerName} · ${formatDisplayDate(slot.dateKey)}: ${Math.round(slot.partnerScore * 100)}% (${slot.partnerMet}/${slot.partnerTotal})`}
                  style={getIntensityColor(slot.partnerScore, 'clay')}
                  className="aspect-square w-full rounded-[3px] border"
                />
              ))}
            </div>
          </div>
        </div>

        <div className="mt-1.5 flex items-center justify-between text-[10px] text-ink-subtle tabular-nums">
          <span>{startLabel}</span>
          <span>{endLabel}</span>
        </div>
      </section>

      {/* Side-by-side fair monthly comparison bars */}
      <section
        aria-label="Monthly comparison"
        className="rounded-[var(--radius-card)] border border-hairline bg-ivory p-4 shadow-[var(--shadow-card)]"
      >
        <h3 className="mb-3 font-display text-lg font-medium text-ink">
          Month side-by-side
        </h3>

        <div className="flex flex-col gap-4">
          <ComparisonMetric
            label="Completion rate"
            primaryName={primaryName}
            partnerName={partnerName}
            primaryPct={summary.primary.monthPercent}
            partnerPct={summary.partner.monthPercent}
            primaryText={`${summary.primary.monthPercent}% (${summary.primary.monthTicks}/${summary.primary.monthPossibleTicks})`}
            partnerText={`${summary.partner.monthPercent}% (${summary.partner.monthTicks}/${summary.partner.monthPossibleTicks})`}
          />

          <ComparisonMetric
            label="Days active"
            primaryName={primaryName}
            partnerName={partnerName}
            primaryPct={
              summary.primary.monthDaysElapsed > 0
                ? Math.round(
                    (summary.primary.monthDaysLogged / summary.primary.monthDaysElapsed) *
                      100,
                  )
                : 0
            }
            partnerPct={
              summary.partner.monthDaysElapsed > 0
                ? Math.round(
                    (summary.partner.monthDaysLogged / summary.partner.monthDaysElapsed) *
                      100,
                  )
                : 0
            }
            primaryText={`${summary.primary.monthDaysLogged} / ${summary.primary.monthDaysElapsed}`}
            partnerText={`${summary.partner.monthDaysLogged} / ${summary.partner.monthDaysElapsed}`}
          />

          <ComparisonMetric
            label="Perfect days"
            primaryName={primaryName}
            partnerName={partnerName}
            primaryPct={
              summary.primary.monthDaysElapsed > 0
                ? Math.round(
                    (summary.primary.monthPerfectDays /
                      summary.primary.monthDaysElapsed) *
                      100,
                  )
                : 0
            }
            partnerPct={
              summary.partner.monthDaysElapsed > 0
                ? Math.round(
                    (summary.partner.monthPerfectDays /
                      summary.partner.monthDaysElapsed) *
                      100,
                  )
                : 0
            }
            primaryText={`${summary.primary.monthPerfectDays} days`}
            partnerText={`${summary.partner.monthPerfectDays} days`}
          />
        </div>
      </section>
    </div>
  );
}

function ComparisonMetric({
  label,
  primaryName,
  partnerName,
  primaryPct,
  partnerPct,
  primaryText,
  partnerText,
}: {
  label: string;
  primaryName: string;
  partnerName: string;
  primaryPct: number;
  partnerPct: number;
  primaryText: string;
  partnerText: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-ink-muted">{label}</span>

      <div className="flex flex-col gap-1.5">
        <div>
          <div className="mb-0.5 flex items-center justify-between text-[11px] tabular-nums">
            <span className="font-medium text-sage">{primaryName}</span>
            <span className="text-ink-muted">{primaryText}</span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-sand">
            <div
              style={{ width: `${Math.min(100, Math.max(0, primaryPct))}%` }}
              className="h-full rounded-full bg-sage transition-all duration-300"
            />
          </div>
        </div>

        <div>
          <div className="mb-0.5 flex items-center justify-between text-[11px] tabular-nums">
            <span className="font-medium text-clay">{partnerName}</span>
            <span className="text-ink-muted">{partnerText}</span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-sand">
            <div
              style={{ width: `${Math.min(100, Math.max(0, partnerPct))}%` }}
              className="h-full rounded-full bg-clay transition-all duration-300"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

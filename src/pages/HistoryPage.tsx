import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, ArrowUpRight } from 'lucide-react';
import { ActivityHeatmap } from '../components/ActivityHeatmap';
import { ConsistencySection } from '../components/ConsistencySection';
import { ProfileSummaryStrip } from '../components/ProfileSummaryStrip';
import { ProfileSwitcher } from '../components/ProfileSwitcher';
import { PROFILE_CONFIGS, resolveProfileHabits } from '../config/habits';
import { computeProfileSummary } from '../lib/consistency';
import {
  formatDisplayDate,
  formatMonthHeading,
  getMonthGrid,
  getMonthParts,
  getTodayLocal,
  shiftMonth,
} from '../lib/dates';
import type { ProfileEntriesMap, ProfileId, ProfileMeta } from '../types/storage';

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

interface HistoryPageProps {
  activeProfileId: ProfileId;
  profileNames: Record<ProfileId, string>;
  profileMeta: ProfileMeta;
  entries: ProfileEntriesMap;
  onProfileChange: (profileId: ProfileId) => void;
  onSelectDate: (dateKey: string) => void;
}

export function HistoryPage({
  activeProfileId,
  profileNames,
  profileMeta,
  entries,
  onProfileChange,
  onSelectDate,
}: HistoryPageProps) {
  const todayKey = getTodayLocal();
  const todayMonth = getMonthParts(todayKey);

  const [viewMonth, setViewMonth] = useState(todayMonth);

  const config = PROFILE_CONFIGS[activeProfileId];
  const habits = useMemo(
    () => resolveProfileHabits(activeProfileId, profileMeta),
    [activeProfileId, profileMeta],
  );
  const isCurrentMonth =
    viewMonth.year === todayMonth.year &&
    viewMonth.monthIndex === todayMonth.monthIndex;

  const canGoNext =
    viewMonth.year < todayMonth.year ||
    (viewMonth.year === todayMonth.year &&
      viewMonth.monthIndex < todayMonth.monthIndex);

  const grid = useMemo(
    () => getMonthGrid(viewMonth.year, viewMonth.monthIndex),
    [viewMonth.year, viewMonth.monthIndex],
  );

  const summary = useMemo(
    () =>
      computeProfileSummary(
        entries,
        activeProfileId,
        viewMonth.year,
        viewMonth.monthIndex,
        todayKey,
      ),
    [entries, activeProfileId, viewMonth.year, viewMonth.monthIndex, todayKey],
  );

  const monthPrefix = `${viewMonth.year}-${String(viewMonth.monthIndex + 1).padStart(2, '0')}-`;

  const monthEntries = useMemo(() => {
    return Object.entries(entries)
      .filter(([dateKey, day]) => {
        if (!dateKey.startsWith(monthPrefix)) return false;
        return habits.some((h) => day[h.id]?.completed || day[h.id]?.topic);
      })
      .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0));
  }, [entries, monthPrefix, habits]);

  const accentDotFilled = config.accent === 'sage' ? 'bg-sage' : 'bg-clay';
  const accentText = config.accent === 'sage' ? 'text-sage' : 'text-clay';
  const accentRing =
    config.accent === 'sage' ? 'border-sage/70 bg-sage-soft/50' : 'border-clay/70 bg-clay-soft/50';
  const accentBadge =
    config.accent === 'sage'
      ? 'bg-sage-soft text-sage border-sage-border'
      : 'bg-clay-soft text-clay border-clay-border';

  return (
    <div className="flex flex-col gap-4">
      <ProfileSwitcher
        activeProfileId={activeProfileId}
        names={profileNames}
        onChange={onProfileChange}
      />

      <ProfileSummaryStrip summary={summary} accent={config.accent} />

      <section
        aria-label={`${profileNames[activeProfileId]}'s monthly history`}
        className="rounded-[var(--radius-card)] border border-hairline bg-ivory p-3.5 shadow-[var(--shadow-card)] sm:p-4"
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() =>
              setViewMonth((prev) => shiftMonth(prev.year, prev.monthIndex, -1))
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
                onClick={() => setViewMonth(todayMonth)}
                className={`mt-1 cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-opacity hover:opacity-85 ${accentBadge}`}
              >
                Back to this month
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              if (canGoNext) {
                setViewMonth((prev) => shiftMonth(prev.year, prev.monthIndex, 1));
              }
            }}
            disabled={!canGoNext}
            aria-label="Next month"
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-sand hover:text-ink focus-visible:ring-2 focus-visible:ring-ink/30 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-ink-muted"
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1 pb-1.5 text-center">
          {WEEKDAY_LABELS.map((label) => (
            <span
              key={label}
              className="text-[11px] font-medium tracking-wide text-ink-subtle"
            >
              {label}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1">
          {grid.map((cell) => {
            if (!cell.inCurrentMonth) {
              return (
                <div
                  key={cell.dateKey}
                  aria-hidden="true"
                  className="flex min-h-[46px] flex-col items-center justify-center rounded-xl text-xs text-ink-subtle/35 tabular-nums"
                >
                  {cell.dayOfMonth}
                </div>
              );
            }

            const isToday = cell.dateKey === todayKey;
            const isFuture = cell.dateKey > todayKey;
            const day = entries[cell.dateKey];
            const completedCount = config.habits.filter(
              (habit) => day?.[habit.id]?.completed,
            ).length;

            return (
              <button
                key={cell.dateKey}
                type="button"
                disabled={isFuture}
                onClick={() => onSelectDate(cell.dateKey)}
                aria-label={`${formatDisplayDate(cell.dateKey)}, ${completedCount} of ${config.habits.length} done`}
                className={[
                  'flex min-h-[46px] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border px-0.5 py-1 text-xs font-medium tabular-nums transition-colors focus-visible:ring-2 focus-visible:ring-ink/30 focus-visible:outline-none',
                  isToday
                    ? `${accentRing} text-ink`
                    : 'border-transparent text-ink hover:border-hairline hover:bg-sand/60',
                  isFuture
                    ? 'cursor-not-allowed text-ink-subtle/45 hover:border-transparent hover:bg-transparent'
                    : '',
                ].join(' ')}
              >
                <span>{cell.dayOfMonth}</span>
                <span className="flex items-center gap-[3px]" aria-hidden="true">
                  {config.habits.map((habit) => {
                    const done = Boolean(day?.[habit.id]?.completed);
                    return (
                      <span
                        key={habit.id}
                        className={[
                          'h-1.5 w-1.5 rounded-full transition-colors',
                          done
                            ? accentDotFilled
                            : isFuture
                              ? 'bg-hairline/60'
                              : 'bg-hairline-strong/80',
                        ].join(' ')}
                      />
                    );
                  })}
                </span>
              </button>
            );
          })}
        </div>

        <p className="mt-3 text-center text-[11px] text-ink-subtle">
          Tap any day to view or update its check-in · {config.habits.length} dots per day
        </p>
      </section>

      <ActivityHeatmap
        profileId={activeProfileId}
        accent={config.accent}
        entries={entries}
        todayKey={todayKey}
        onSelectDate={onSelectDate}
      />

      <ConsistencySection
        profileId={activeProfileId}
        profileMeta={profileMeta}
        accent={config.accent}
        entries={entries}
        todayKey={todayKey}
        onSelectDate={onSelectDate}
      />

      <section aria-label="Logged days this month" className="flex flex-col gap-2">
        <h3 className="px-1 text-xs font-medium tracking-wide text-ink-muted">
          Logged days in {formatMonthHeading(viewMonth.year, viewMonth.monthIndex)}
        </h3>

        {monthEntries.length === 0 ? (
          <div className="rounded-[var(--radius-card)] border border-dashed border-hairline-strong bg-ivory/60 px-4 py-6 text-center">
            <p className="text-sm text-ink-muted">
              No habits logged for {profileNames[activeProfileId]} in this month yet.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {monthEntries.map(([dateKey, day]) => {
              const completedHabits = habits.filter(
                (habit) => day[habit.id]?.completed,
              );
              const topicHabit = habits.find((h) => h.hasTopic);
              const topicText = topicHabit ? day[topicHabit.id]?.topic : undefined;

              return (
                <button
                  key={dateKey}
                  type="button"
                  onClick={() => onSelectDate(dateKey)}
                  className="group flex w-full cursor-pointer flex-col gap-1.5 rounded-[var(--radius-card)] border border-hairline bg-ivory px-4 py-3 text-left shadow-[var(--shadow-card)] transition-colors hover:border-hairline-strong focus-visible:ring-2 focus-visible:ring-ink/30 focus-visible:outline-none"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-ink tabular-nums">
                      {formatDisplayDate(dateKey)}
                      {dateKey === todayKey && (
                        <span className={`ml-2 text-xs font-normal ${accentText}`}>
                          Today
                        </span>
                      )}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs text-ink-muted tabular-nums">
                      <span>
                        {completedHabits.length} of {config.habits.length}
                      </span>
                      <ArrowUpRight
                        className="h-3.5 w-3.5 text-ink-subtle transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                        aria-hidden="true"
                      />
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {completedHabits.map((habit) => (
                      <span
                        key={habit.id}
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${accentBadge}`}
                      >
                        {habit.label}
                      </span>
                    ))}
                  </div>

                  {topicText && (
                    <p className="mt-0.5 text-xs text-ink-muted">
                      Topic: <span className="text-ink">{topicText}</span>
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

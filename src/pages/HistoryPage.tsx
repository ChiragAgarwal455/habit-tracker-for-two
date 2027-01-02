import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, ArrowUpRight } from 'lucide-react';
import { ActivityHeatmap } from '../components/ActivityHeatmap';
import { ConsistencySection } from '../components/ConsistencySection';
import { ProfileSummaryStrip } from '../components/ProfileSummaryStrip';
import {
  HistoryModeSwitcher,
  type HistoryViewMode,
} from '../components/ProfileSwitcher';
import { TogetherView } from '../components/TogetherView';
import {
  PROFILE_CONFIGS,
  formatDefaultHabitLabelFromId,
  getActiveHabits,
  getHabitById,
} from '../config/habits';
import { computeProfileSummary } from '../lib/consistency';
import {
  formatDisplayDate,
  formatMonthHeading,
  getMonthGrid,
  getMonthParts,
  getTodayLocal,
  shiftMonth,
} from '../lib/dates';
import {
  formatHabitValue,
  getDayMetCount,
  getDayScore,
  getIntensityColor,
  isHabitMet,
} from '../lib/progress';
import type { ProfileId, TrackerDataV2 } from '../types/storage';

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

interface HistoryPageProps {
  data: TrackerDataV2;
  onProfileChange: (profileId: ProfileId) => void;
  onSelectDate: (profileId: ProfileId, dateKey: string) => void;
}

export function HistoryPage({
  data,
  onProfileChange,
  onSelectDate,
}: HistoryPageProps) {
  const todayKey = getTodayLocal();
  const todayMonth = getMonthParts(todayKey);

  const [mode, setMode] = useState<HistoryViewMode>(data.activeProfileId);
  const [viewMonth, setViewMonth] = useState(todayMonth);

  const names = {
    primary: data.profiles.primary.name,
    partner: data.profiles.partner.name,
  };

  const handleModeChange = (nextMode: HistoryViewMode) => {
    setMode(nextMode);
    if (nextMode !== 'us') {
      onProfileChange(nextMode);
    }
  };

  const activeProfileId: ProfileId = mode === 'us' ? data.activeProfileId : mode;
  const profileMeta = data.profiles[activeProfileId];
  const entries = data.entries[activeProfileId];
  const config = PROFILE_CONFIGS[activeProfileId];
  const activeHabits = getActiveHabits(profileMeta);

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
        profileMeta,
        viewMonth.year,
        viewMonth.monthIndex,
        todayKey,
      ),
    [entries, profileMeta, viewMonth.year, viewMonth.monthIndex, todayKey],
  );

  const monthPrefix = `${viewMonth.year}-${String(viewMonth.monthIndex + 1).padStart(2, '0')}-`;

  const monthEntries = useMemo(() => {
    return Object.entries(entries)
      .filter(([dateKey, day]) => {
        if (!dateKey.startsWith(monthPrefix)) return false;
        return Object.values(day).some(
          (state) =>
            state.completed ||
            (typeof state.value === 'number' && state.value > 0) ||
            Boolean(state.topic),
        );
      })
      .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0));
  }, [entries, monthPrefix]);

  if (mode === 'us') {
    return (
      <div className="flex flex-col gap-4">
        <HistoryModeSwitcher
          activeMode="us"
          names={names}
          onChange={handleModeChange}
        />
        <TogetherView
          data={data}
          viewMonth={viewMonth}
          todayMonth={todayMonth}
          todayKey={todayKey}
          onChangeMonth={setViewMonth}
          onOpenProfileHistory={(profileId) => handleModeChange(profileId)}
        />
      </div>
    );
  }

  const accentDotFilled = config.accent === 'sage' ? 'bg-sage' : 'bg-clay';
  const accentText = config.accent === 'sage' ? 'text-sage' : 'text-clay';
  const accentRing =
    config.accent === 'sage'
      ? 'border-sage/70 bg-sage-soft/50'
      : 'border-clay/70 bg-clay-soft/50';
  const accentBadge =
    config.accent === 'sage'
      ? 'bg-sage-soft text-sage border-sage-border'
      : 'bg-clay-soft text-clay border-clay-border';

  return (
    <div className="flex flex-col gap-4">
      <HistoryModeSwitcher
        activeMode={activeProfileId}
        names={names}
        onChange={handleModeChange}
      />

      <ProfileSummaryStrip summary={summary} accent={config.accent} />

      <section
        aria-label={`${names[activeProfileId]}'s monthly history`}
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
            const metCount = getDayMetCount(activeHabits, day);
            const score = getDayScore(activeHabits, day);

            return (
              <button
                key={cell.dateKey}
                type="button"
                disabled={isFuture}
                onClick={() => onSelectDate(activeProfileId, cell.dateKey)}
                aria-label={`${formatDisplayDate(cell.dateKey)}, ${metCount} of ${activeHabits.length} done`}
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
                {activeHabits.length <= 5 ? (
                  <span className="flex items-center gap-[3px]" aria-hidden="true">
                    {activeHabits.map((habit) => {
                      const done = isHabitMet(habit, day?.[habit.id]);
                      const val = day?.[habit.id]?.value;
                      const partial =
                        habit.mode === 'target' &&
                        typeof val === 'number' &&
                        val > 0 &&
                        habit.target &&
                        habit.target > 0 &&
                        val < habit.target
                          ? val / habit.target
                          : 0;
                      return (
                        <span
                          key={habit.id}
                          style={
                            partial > 0
                              ? getIntensityColor(partial, config.accent)
                              : undefined
                          }
                          className={[
                            'h-1.5 w-1.5 rounded-full transition-colors',
                            partial > 0
                              ? ''
                              : done
                                ? accentDotFilled
                                : isFuture
                                  ? 'bg-hairline/60'
                                  : 'bg-hairline-strong/80',
                          ].join(' ')}
                        />
                      );
                    })}
                  </span>
                ) : (
                  <span
                    aria-hidden="true"
                    style={
                      score > 0
                        ? getIntensityColor(score, config.accent)
                        : undefined
                    }
                    className={[
                      'rounded-full px-1.5 text-[9px] leading-tight font-semibold',
                      score > 0
                        ? score >= 0.65
                          ? 'text-ivory'
                          : 'text-ink'
                        : 'text-ink-subtle/60',
                    ].join(' ')}
                  >
                    {metCount}/{activeHabits.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <p className="mt-3 text-center text-[11px] text-ink-subtle">
          Tap any day to view or update its check-in ·{' '}
          {activeHabits.length <= 5
            ? `${activeHabits.length} dots per day`
            : `${activeHabits.length} active habits`}
        </p>
      </section>

      <ActivityHeatmap
        profileId={activeProfileId}
        profileMeta={profileMeta}
        accent={config.accent}
        entries={entries}
        todayKey={todayKey}
        onSelectDate={(dateKey) => onSelectDate(activeProfileId, dateKey)}
      />

      <ConsistencySection
        profileMeta={profileMeta}
        accent={config.accent}
        entries={entries}
        todayKey={todayKey}
        onSelectDate={(dateKey) => onSelectDate(activeProfileId, dateKey)}
      />

      <section aria-label="Logged days this month" className="flex flex-col gap-2">
        <h3 className="px-1 text-xs font-medium tracking-wide text-ink-muted">
          Logged days in {formatMonthHeading(viewMonth.year, viewMonth.monthIndex)}
        </h3>

        {monthEntries.length === 0 ? (
          <div className="rounded-[var(--radius-card)] border border-dashed border-hairline-strong bg-ivory/60 px-4 py-6 text-center">
            <p className="text-sm text-ink-muted">
              No habits logged for {names[activeProfileId]} in this month yet.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {monthEntries.map(([dateKey, day]) => {
              const metCount = getDayMetCount(activeHabits, day);
              const items = Object.entries(day)
                .map(([habitId, state]) => {
                  const habit = getHabitById(profileMeta, habitId);
                  const label =
                    habit?.label ??
                    profileMeta.habitLabels?.[habitId] ??
                    formatDefaultHabitLabelFromId(habitId);
                  const showPartial =
                    habit?.mode === 'target' && typeof state.value === 'number' && state.value > 0;
                  return { habitId, habit, label, state, showPartial };
                })
                .filter(
                  (x) =>
                    x.state.completed || x.showPartial || Boolean(x.state.topic),
                );

              const noteItems = items.filter((x) => Boolean(x.state.topic));

              return (
                <button
                  key={dateKey}
                  type="button"
                  onClick={() => onSelectDate(activeProfileId, dateKey)}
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
                        {metCount} of {activeHabits.length}
                      </span>
                      <ArrowUpRight
                        className="h-3.5 w-3.5 text-ink-subtle transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                        aria-hidden="true"
                      />
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {items
                      .filter((x) => x.state.completed || x.showPartial)
                      .map((item) => (
                        <span
                          key={item.habitId}
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${accentBadge}`}
                        >
                          {item.label}
                          {item.showPartial && item.habit
                            ? ` · ${formatHabitValue(item.habit, item.state.value)}`
                            : ''}
                          {item.habit?.archived ? ' (archived)' : ''}
                        </span>
                      ))}
                  </div>

                  {noteItems.length > 0 && (
                    <div className="mt-0.5 flex flex-col gap-0.5">
                      {noteItems.map((note) => (
                        <p key={note.habitId} className="text-xs text-ink-muted">
                          {note.label}:{' '}
                          <span className="text-ink">{note.state.topic}</span>
                        </p>
                      ))}
                    </div>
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

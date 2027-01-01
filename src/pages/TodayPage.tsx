import { Check, AlertCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PROFILE_CONFIGS, getActiveHabits } from '../config/habits';
import { DateStepper } from '../components/DateStepper';
import { HabitCard } from '../components/HabitCard';
import { ProfileSwitcher } from '../components/ProfileSwitcher';
import { getDayMetCount, getDayScore } from '../lib/progress';
import type { SaveStatus } from '../hooks/useTracker';
import type { DayEntryMap, ProfileId, ProfileMeta } from '../types/storage';

interface TodayPageProps {
  activeProfileId: ProfileId;
  profileNames: Record<ProfileId, string>;
  profileMeta: ProfileMeta;
  dateKey: string;
  dayEntries: DayEntryMap | undefined;
  saveStatus: SaveStatus;
  onProfileChange: (profileId: ProfileId) => void;
  onDateChange: (dateKey: string) => void;
  onToggleHabit: (habitId: string, completed: boolean) => void;
  onValueChange: (
    habitId: string,
    value: number,
    options?: { immediate?: boolean },
  ) => void;
  onTopicChange: (
    habitId: string,
    topic: string,
    options?: { immediate?: boolean },
  ) => void;
}

export function TodayPage({
  activeProfileId,
  profileNames,
  profileMeta,
  dateKey,
  dayEntries,
  saveStatus,
  onProfileChange,
  onDateChange,
  onToggleHabit,
  onValueChange,
  onTopicChange,
}: TodayPageProps) {
  const config = PROFILE_CONFIGS[activeProfileId];
  const habits = getActiveHabits(profileMeta);
  const completedCount = getDayMetCount(habits, dayEntries);
  const dayScorePct = Math.round(getDayScore(habits, dayEntries) * 100);
  const hasPartialTarget = habits.some((h) => {
    if (h.mode !== 'target') return false;
    const val = dayEntries?.[h.id]?.value;
    const target = h.target && h.target > 0 ? h.target : 1;
    return typeof val === 'number' && val > 0 && val < target;
  });

  const accentTextClass =
    config.accent === 'sage' ? 'text-sage' : 'text-clay';

  return (
    <div className="flex flex-col gap-4">
      <ProfileSwitcher
        activeProfileId={activeProfileId}
        names={profileNames}
        onChange={onProfileChange}
      />

      <DateStepper
        dateKey={dateKey}
        onChange={onDateChange}
        accent={config.accent}
      />

      <section aria-label={`${profileNames[activeProfileId]}'s daily habits`}>
        <div className="mb-2.5 flex items-center justify-between gap-2 px-1">
          <p className="text-xs font-medium tracking-wide text-ink-muted tabular-nums">
            <span className={accentTextClass}>{completedCount}</span> of{' '}
            {habits.length} done
            {hasPartialTarget && (
              <span className="ml-1.5 text-ink-subtle">({dayScorePct}%)</span>
            )}
          </p>

          <div
            aria-live="polite"
            className="flex min-h-[18px] items-center gap-1 text-xs text-ink-subtle"
          >
            {saveStatus === 'saving' && <span>Saving…</span>}
            {saveStatus === 'saved' && (
              <span className="inline-flex items-center gap-1 text-sage">
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Saved
              </span>
            )}
            {saveStatus === 'error' && (
              <span className="inline-flex items-center gap-1 text-danger">
                <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                Not saved
              </span>
            )}
          </div>
        </div>

        {habits.length === 0 ? (
          <div className="rounded-[var(--radius-card)] border border-dashed border-hairline-strong bg-ivory/70 px-6 py-10 text-center">
            <p className="text-sm font-medium text-ink">
              No active habits for {profileNames[activeProfileId]}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              Add or restore habits anytime in Settings.
            </p>
            <Link
              to="/settings"
              className={`mt-3 inline-flex rounded-lg border px-3.5 py-2 text-xs font-medium ${
                config.accent === 'sage'
                  ? 'border-sage-border bg-sage-soft text-sage'
                  : 'border-clay-border bg-clay-soft text-clay'
              }`}
            >
              Open Manage Habits
            </Link>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {habits.map((habit) => (
              <HabitCard
                key={`${activeProfileId}-${dateKey}-${habit.id}`}
                habit={habit}
                state={dayEntries?.[habit.id]}
                accent={config.accent}
                onToggle={(completed) => onToggleHabit(habit.id, completed)}
                onValueChange={
                  habit.mode === 'target'
                    ? (value, options) => onValueChange(habit.id, value, options)
                    : undefined
                }
                onTopicChange={
                  habit.hasTopic
                    ? (topic, options) => onTopicChange(habit.id, topic, options)
                    : undefined
                }
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

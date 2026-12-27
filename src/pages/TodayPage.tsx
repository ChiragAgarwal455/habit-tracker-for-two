import { Check, AlertCircle } from 'lucide-react';
import { PROFILE_CONFIGS, resolveProfileHabits } from '../config/habits';
import { DateStepper } from '../components/DateStepper';
import { HabitCard } from '../components/HabitCard';
import { ProfileSwitcher } from '../components/ProfileSwitcher';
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
  onTopicChange,
}: TodayPageProps) {
  const config = PROFILE_CONFIGS[activeProfileId];
  const habits = resolveProfileHabits(activeProfileId, profileMeta);
  const completedCount = habits.filter(
    (habit) => dayEntries?.[habit.id]?.completed,
  ).length;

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
          <p className="text-xs font-medium tracking-wide text-ink-muted">
            <span className={accentTextClass}>{completedCount}</span> of{' '}
            {habits.length} done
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

        <div className="flex flex-col gap-2.5">
          {habits.map((habit) => (
            <HabitCard
              key={`${activeProfileId}-${dateKey}-${habit.id}`}
              habit={habit}
              state={dayEntries?.[habit.id]}
              accent={config.accent}
              onToggle={(completed) => onToggleHabit(habit.id, completed)}
              onTopicChange={
                habit.hasTopic
                  ? (topic, options) => onTopicChange(habit.id, topic, options)
                  : undefined
              }
            />
          ))}
        </div>
      </section>
    </div>
  );
}

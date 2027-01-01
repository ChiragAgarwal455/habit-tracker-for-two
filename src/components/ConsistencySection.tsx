import { useMemo, useState } from 'react';
import {
  computeProfileConsistency,
  computeRollingDailyTicks,
} from '../lib/consistency';
import { formatDisplayDate, formatTopicDate } from '../lib/dates';
import { getIntensityColor } from '../lib/progress';
import type { ProfileAccent, ProfileEntriesMap, ProfileMeta } from '../types/storage';

type MatrixRange = 7 | 28;

interface ConsistencySectionProps {
  profileMeta: ProfileMeta;
  accent: ProfileAccent;
  entries: ProfileEntriesMap;
  todayKey: string;
  onSelectDate?: (dateKey: string) => void;
}

export function ConsistencySection({
  profileMeta,
  accent,
  entries,
  todayKey,
  onSelectDate,
}: ConsistencySectionProps) {
  const [range, setRange] = useState<MatrixRange>(28);

  const stats = useMemo(
    () => computeProfileConsistency(entries, profileMeta, todayKey),
    [entries, profileMeta, todayKey],
  );

  const dailyTicks = useMemo(
    () => computeRollingDailyTicks(entries, profileMeta, range, todayKey),
    [entries, profileMeta, range, todayKey],
  );

  const milestoneClass =
    accent === 'sage'
      ? 'border-sage-border bg-sage-soft text-sage'
      : 'border-clay-border bg-clay-soft text-clay';
  const activeToggleClass =
    accent === 'sage'
      ? 'bg-ivory text-sage shadow-[0_1px_2px_rgba(38,34,31,0.06)]'
      : 'bg-ivory text-clay shadow-[0_1px_2px_rgba(38,34,31,0.06)]';

  const startLabel =
    dailyTicks.length > 0
      ? formatDisplayDate(dailyTicks[0].dateKey).replace(/^[A-Za-z]+,\s*/, '')
      : '';
  const endLabel =
    dailyTicks.length > 0
      ? formatDisplayDate(dailyTicks[dailyTicks.length - 1].dateKey).replace(/^[A-Za-z]+,\s*/, '')
      : '';

  return (
    <section
      aria-label="Gentle consistency"
      className="rounded-[var(--radius-card)] border border-hairline bg-ivory p-4 shadow-[var(--shadow-card)]"
    >
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-medium text-ink">
            Habit rhythm
          </h3>
          <p className="mt-0.5 text-[11px] text-ink-subtle">
            Last {range} days · proportional shade · 1-day grace streak
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Consistency range"
          className="inline-flex shrink-0 rounded-lg border border-hairline bg-sand/75 p-0.5 text-[11px] font-medium"
        >
          {([7, 28] as const).map((days) => (
            <button
              key={days}
              type="button"
              role="tab"
              aria-selected={range === days}
              onClick={() => setRange(days)}
              className={[
                'min-h-[30px] cursor-pointer rounded-md px-2.5 transition-colors focus-visible:ring-2 focus-visible:ring-ink/30 focus-visible:outline-none',
                range === days ? activeToggleClass : 'text-ink-muted hover:text-ink',
              ].join(' ')}
            >
              {days}d
            </button>
          ))}
        </div>
      </div>

      {stats.length === 0 ? (
        <p className="py-4 text-center text-xs text-ink-muted">
          No active habits yet. Add habits in Settings to track rhythm here.
        </p>
      ) : (
        <>
          <div className="mb-3.5 border-b border-hairline/80 pb-3">
            <div
              aria-label={`Daily completions over last ${range} days`}
              className="flex h-10 items-end gap-[3px]"
            >
              {dailyTicks.map((slot) => {
                const heightPct = slot.score > 0 ? Math.max(16, Math.round(slot.score * 100)) : 8;
                const pct = Math.round(slot.score * 100);
                return (
                  <button
                    key={slot.dateKey}
                    type="button"
                    onClick={() => onSelectDate?.(slot.dateKey)}
                    title={`${formatTopicDate(slot.dateKey)}: ${pct}% (${slot.metCount}/${slot.totalCount} met)`}
                    aria-label={`${formatTopicDate(slot.dateKey)}: ${pct}%`}
                    className="flex h-full flex-1 cursor-pointer items-end focus-visible:outline-none"
                  >
                    <span
                      style={{
                        height: `${heightPct}%`,
                        backgroundColor:
                          slot.score > 0
                            ? getIntensityColor(slot.score, accent).backgroundColor
                            : undefined,
                      }}
                      className={[
                        'w-full rounded-t-[3px] transition-all duration-150',
                        slot.score > 0 ? '' : 'bg-hairline-strong/45',
                      ].join(' ')}
                    />
                  </button>
                );
              })}
            </div>
            <div className="mt-1 flex items-center justify-between text-[10px] text-ink-subtle tabular-nums">
              <span>{startLabel}</span>
              <span>{endLabel}</span>
            </div>
          </div>

          <ul className="divide-y divide-hairline/75">
            {stats.map((item) => {
              const slots = range === 7 ? item.last7 : item.last28;
              const windowCount = range === 7 ? item.rolling7Count : item.rolling28Count;

              return (
                <li
                  key={item.habitId}
                  className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <span className="truncate text-sm font-medium text-ink">
                        {item.label}
                      </span>
                      {item.milestone !== null && (
                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium tabular-nums ${milestoneClass}`}
                        >
                          {item.milestone}-day mark
                        </span>
                      )}
                    </div>

                    <span
                      className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold tabular-nums"
                      title={
                        item.gentleRunDays > 0
                          ? `${item.gentleRunDays}-day gentle streak${item.usedGraceDay ? ' (includes 1-day grace)' : ''}`
                          : 'No active streak'
                      }
                    >
                      {item.gentleRunDays > 0 ? (
                        <>
                          <span className="text-ink">{item.gentleRunDays}</span>
                          <span aria-hidden="true">🔥</span>
                        </>
                      ) : (
                        <span className="font-normal text-ink-subtle">—</span>
                      )}
                    </span>
                  </div>

                  {range === 7 ? (
                    <div
                      className="grid grid-cols-7 gap-1.5"
                      aria-label={`${item.label}: ${windowCount} of last 7 days`}
                    >
                      {slots.map((slot) => (
                        <span
                          key={slot.dateKey}
                          title={`${formatDisplayDate(slot.dateKey)}: ${Math.round(slot.progress * 100)}%`}
                          style={getIntensityColor(slot.progress, accent)}
                          className="h-3.5 rounded-[5px] border transition-colors"
                        />
                      ))}
                    </div>
                  ) : (
                    <div
                      className="grid grid-cols-14 gap-[3px] sm:grid-cols-28"
                      aria-label={`${item.label}: ${windowCount} of last 28 days`}
                    >
                      {slots.map((slot) => (
                        <span
                          key={slot.dateKey}
                          title={`${formatDisplayDate(slot.dateKey)}: ${Math.round(slot.progress * 100)}%`}
                          style={getIntensityColor(slot.progress, accent)}
                          className="aspect-square w-full rounded-[3px] border transition-colors"
                        />
                      ))}
                    </div>
                  )}

                  <p className="text-[11px] text-ink-muted tabular-nums">
                    {windowCount}/{range} days · best run {item.bestRunDays} ·{' '}
                    {item.totalDays} {item.totalDays === 1 ? 'day' : 'days'} total
                    {item.usedGraceDay && item.gentleRunDays > 0 ? ' · grace active' : ''}
                  </p>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

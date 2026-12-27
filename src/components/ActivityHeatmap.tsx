import { useEffect, useMemo, useRef } from 'react';
import { computeActivityHeatmap } from '../lib/consistency';
import { formatDisplayDate } from '../lib/dates';
import type { ProfileAccent, ProfileEntriesMap, ProfileId } from '../types/storage';

interface ActivityHeatmapProps {
  profileId: ProfileId;
  accent: ProfileAccent;
  entries: ProfileEntriesMap;
  todayKey: string;
  weeks?: number;
  onSelectDate: (dateKey: string) => void;
}

const ROW_LABELS = ['Mon', '', 'Wed', '', 'Fri', '', 'Sun'] as const;

const SAGE_RAMP = [
  'bg-sand/85 border-hairline/70',
  'bg-[#d4e4dc] border-[#bfd5ca]',
  'bg-[#9ec1b1] border-[#89b19f]',
  'bg-[#5e8e7b] border-[#4e7c6a]',
  'bg-[#3f6b5b] border-[#33574a]',
] as const;

const CLAY_RAMP = [
  'bg-sand/85 border-hairline/70',
  'bg-[#f2dcd3] border-[#e6c7ba]',
  'bg-[#dfaf9e] border-[#d39c88]',
  'bg-[#c27e66] border-[#b26c54]',
  'bg-[#a65d46] border-[#8f4e39]',
] as const;

export function ActivityHeatmap({
  profileId,
  accent,
  entries,
  todayKey,
  weeks = 20,
  onSelectDate,
}: ActivityHeatmapProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const ramp = accent === 'sage' ? SAGE_RAMP : CLAY_RAMP;

  const columns = useMemo(
    () => computeActivityHeatmap(entries, profileId, weeks, todayKey),
    [entries, profileId, weeks, todayKey],
  );

  // Start scrolled to the rightmost (most recent) weeks on narrower screens.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollLeft = el.scrollWidth;
    }
  }, [profileId, columns.length]);

  return (
    <section
      aria-label={`Last ${weeks} weeks activity`}
      className="rounded-[var(--radius-card)] border border-hairline bg-ivory p-4 shadow-[var(--shadow-card)]"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[10px] font-semibold tracking-wider text-ink-subtle uppercase">
            Consistency map
          </p>
          <h3 className="mt-0.5 font-display text-lg font-medium text-ink">
            Last {weeks} weeks, inked daily
          </h3>
        </div>

        <div className="flex items-center gap-1 text-[10px] font-medium tracking-wide text-ink-subtle uppercase">
          <span className="mr-0.5">Less</span>
          {ramp.map((cls, idx) => (
            <span
              key={idx}
              aria-hidden="true"
              className={`h-2.5 w-2.5 rounded-[3px] border ${cls}`}
            />
          ))}
          <span className="ml-0.5">More</span>
        </div>
      </div>

      <div className="flex gap-2">
        <div
          aria-hidden="true"
          className="mt-5 grid shrink-0 grid-rows-7 gap-1 pr-0.5 text-[10px] font-medium text-ink-subtle"
        >
          {ROW_LABELS.map((label, i) => (
            <span key={i} className="flex h-[15px] items-center leading-none">
              {label}
            </span>
          ))}
        </div>

        <div
          ref={scrollRef}
          className="min-w-0 flex-1 overflow-x-auto pb-1"
        >
          <div className="inline-flex flex-col gap-1">
            {/* Month labels row */}
            <div className="flex gap-1">
              {columns.map((col) => (
                <div
                  key={col.weekStartKey}
                  className="h-4 w-[15px] overflow-visible text-[9px] font-semibold tracking-wide whitespace-nowrap text-ink-subtle"
                >
                  {col.monthLabel ?? ''}
                </div>
              ))}
            </div>

            {/* 7-row × N-week matrix */}
            <div className="flex gap-1">
              {columns.map((col) => (
                <div key={col.weekStartKey} className="flex flex-col gap-1">
                  {col.cells.map((cell) => {
                    if (cell.isFuture) {
                      return (
                        <span
                          key={cell.dateKey}
                          aria-hidden="true"
                          className="h-[15px] w-[15px] rounded-[4px] border border-transparent bg-transparent"
                        />
                      );
                    }
                    const colorClass = ramp[Math.min(4, Math.max(0, cell.count))];
                    const label = `${formatDisplayDate(cell.dateKey)}: ${cell.count} of 4 done`;
                    const isToday = cell.dateKey === todayKey;

                    return (
                      <button
                        key={cell.dateKey}
                        type="button"
                        onClick={() => onSelectDate(cell.dateKey)}
                        title={label}
                        aria-label={label}
                        className={[
                          'h-[15px] w-[15px] cursor-pointer rounded-[4px] border transition-transform duration-100 hover:scale-110 focus-visible:ring-2 focus-visible:ring-ink/40 focus-visible:outline-none',
                          colorClass,
                          isToday ? 'ring-1 ring-ink/45 ring-offset-1 ring-offset-ivory' : '',
                        ].join(' ')}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <p className="mt-2 text-[11px] text-ink-subtle">
        Tap any square to open that day&rsquo;s check-in · color depth shows 0 to 4 habits done
      </p>
    </section>
  );
}

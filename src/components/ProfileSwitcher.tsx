import { PROFILE_CONFIGS, PROFILE_IDS } from '../config/habits';
import type { ProfileId } from '../types/storage';

interface ProfileSwitcherProps {
  activeProfileId: ProfileId;
  names: Record<ProfileId, string>;
  onChange: (profileId: ProfileId) => void;
}

export function ProfileSwitcher({
  activeProfileId,
  names,
  onChange,
}: ProfileSwitcherProps) {
  return (
    <div
      role="tablist"
      aria-label="Switch profile"
      className="grid grid-cols-2 gap-1 rounded-[var(--radius-control)] border border-hairline bg-sand/75 p-1"
    >
      {PROFILE_IDS.map((profileId) => {
        const isActive = activeProfileId === profileId;
        const accent = PROFILE_CONFIGS[profileId].accent;
        const dotColor = accent === 'sage' ? 'bg-sage' : 'bg-clay';
        const activeRing =
          accent === 'sage'
            ? 'border-sage-border bg-ivory text-ink'
            : 'border-clay-border bg-ivory text-ink';

        return (
          <button
            key={profileId}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(profileId)}
            className={[
              'flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-[0.6rem] border px-3 py-2 text-sm font-medium transition-all duration-150 focus-visible:ring-2 focus-visible:ring-ink/30 focus-visible:outline-none',
              isActive
                ? `${activeRing} shadow-[0_1px_2px_rgba(38,34,31,0.06)]`
                : 'border-transparent text-ink-muted hover:text-ink',
            ].join(' ')}
          >
            <span
              aria-hidden="true"
              className={[
                'h-2.5 w-2.5 rounded-full transition-opacity duration-150',
                dotColor,
                isActive ? 'opacity-100' : 'opacity-45',
              ].join(' ')}
            />
            <span className="truncate">{names[profileId]}</span>
          </button>
        );
      })}
    </div>
  );
}

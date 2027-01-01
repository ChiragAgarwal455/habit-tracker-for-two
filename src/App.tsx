import { useState } from 'react';
import { NavLink, Route, Routes, useNavigate } from 'react-router-dom';
import { AlertTriangle, FolderOpen, Calendar, CheckSquare, Loader2, Settings, X } from 'lucide-react';
import { AuthGate } from './components/AuthGate';
import { SyncBadge } from './components/SyncBadge';
import { Toast } from './components/Toast';
import { APP_CONFIG, PROFILE_CONFIGS } from './config/habits';
import { useAuth } from './hooks/useAuth';
import { useTracker } from './hooks/useTracker';
import { getTodayLocal } from './lib/dates';
import { HistoryPage } from './pages/HistoryPage';
import { SettingsPage } from './pages/SettingsPage';
import { TodayPage } from './pages/TodayPage';
import { TopicsPage } from './pages/TopicsPage';

const NAV_ITEMS = [
  { to: '/', label: 'Today', icon: CheckSquare, end: true },
  { to: '/history', label: 'History', icon: Calendar, end: false },
  { to: '/topics', label: 'Notes', icon: FolderOpen, end: false },
  { to: '/settings', label: 'Settings', icon: Settings, end: false },
] as const;

function TrackerShell({
  cloudConfigured,
  cloudUserId,
  userEmail,
  onSignOut,
}: {
  cloudConfigured: boolean;
  cloudUserId: string | null;
  userEmail: string | null;
  onSignOut: () => void;
}) {
  const tracker = useTracker({ cloudUserId });
  const navigate = useNavigate();
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayLocal());

  const activeProfileId = tracker.data.activeProfileId;
  const activeAccent = PROFILE_CONFIGS[activeProfileId].accent;
  const activeNavColor = activeAccent === 'sage' ? 'text-sage' : 'text-clay';
  const profileNames = {
    primary: tracker.data.profiles.primary.name,
    partner: tracker.data.profiles.partner.name,
  };

  return (
    <div className="min-h-dvh bg-linen text-ink">
      <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col px-4 pt-5 pb-24 sm:px-6 sm:pt-7 sm:pb-20">
        <header className="mb-4 flex items-center justify-between gap-3">
          <h1 className="font-display text-2xl font-medium tracking-tight text-ink">
            {APP_CONFIG.title}
          </h1>
          <SyncBadge status={tracker.cloudStatus} />
        </header>

        <nav
          aria-label="Primary navigation"
          className="mb-4 hidden gap-1 rounded-[var(--radius-control)] border border-hairline bg-sand/70 p-1 sm:flex"
        >
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                [
                  'flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  isActive
                    ? `bg-ivory ${activeNavColor} shadow-[0_1px_2px_rgba(38,34,31,0.06)]`
                    : 'text-ink-muted hover:text-ink',
                ].join(' ')
              }
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        {tracker.storageAlert && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2.5 rounded-[var(--radius-control)] border border-warning/30 bg-warning-soft px-3.5 py-3 text-xs leading-relaxed text-warning"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p className="flex-1">{tracker.storageAlert.message}</p>
            <button
              type="button"
              onClick={tracker.dismissStorageAlert}
              aria-label="Dismiss storage warning"
              className="cursor-pointer rounded p-0.5 opacity-75 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        <main className="flex-1">
          <Routes>
            <Route
              path="/"
              element={
                <TodayPage
                  activeProfileId={activeProfileId}
                  profileNames={profileNames}
                  profileMeta={tracker.data.profiles[activeProfileId]}
                  dateKey={selectedDate}
                  dayEntries={tracker.data.entries[activeProfileId][selectedDate]}
                  saveStatus={tracker.saveStatus}
                  onProfileChange={tracker.setActiveProfile}
                  onDateChange={(nextDate) => {
                    tracker.flushPendingSave();
                    setSelectedDate(nextDate);
                  }}
                  onToggleHabit={(habitId, completed) =>
                    tracker.setHabitCompleted(
                      activeProfileId,
                      selectedDate,
                      habitId,
                      completed,
                    )
                  }
                  onValueChange={(habitId, value, options) =>
                    tracker.setHabitValue(
                      activeProfileId,
                      selectedDate,
                      habitId,
                      value,
                      options,
                    )
                  }
                  onTopicChange={(habitId, topic, options) =>
                    tracker.setHabitTopic(
                      activeProfileId,
                      selectedDate,
                      habitId,
                      topic,
                      options,
                    )
                  }
                />
              }
            />
            <Route
              path="/history"
              element={
                <HistoryPage
                  data={tracker.data}
                  onProfileChange={tracker.setActiveProfile}
                  onSelectDate={(profileId, dateKey) => {
                    tracker.flushPendingSave();
                    tracker.setActiveProfile(profileId);
                    setSelectedDate(dateKey);
                    navigate('/');
                  }}
                />
              }
            />
            <Route
              path="/topics"
              element={
                <TopicsPage
                  data={tracker.data}
                  onProfileChange={tracker.setActiveProfile}
                  onEditTopic={tracker.updateTopicEntry}
                  onDeleteTopic={tracker.deleteTopicEntry}
                  onOpenDate={(profileId, dateKey) => {
                    tracker.flushPendingSave();
                    tracker.setActiveProfile(profileId);
                    setSelectedDate(dateKey);
                    navigate('/');
                  }}
                />
              }
            />
            <Route
              path="/settings"
              element={
                <SettingsPage
                  data={tracker.data}
                  storageAlert={tracker.storageAlert}
                  cloudConfigured={cloudConfigured}
                  cloudStatus={tracker.cloudStatus}
                  cloudError={tracker.cloudError}
                  userEmail={userEmail}
                  hasLocalEntriesToMigrate={tracker.hasLocalEntriesToMigrate}
                  onUploadLocalToCloud={tracker.uploadLocalCacheToCloud}
                  onSignOut={onSignOut}
                  onUpdateProfileName={tracker.updateProfileName}
                  onAddHabit={tracker.addHabit}
                  onUpdateHabit={tracker.updateHabit}
                  onMoveHabit={tracker.moveHabit}
                  onArchiveHabit={tracker.archiveHabit}
                  onRestoreHabit={tracker.restoreHabit}
                  onDeleteHabit={tracker.deleteHabit}
                  onExportBackup={tracker.markBackupExported}
                  onReplaceData={tracker.replaceData}
                  onNotify={(msg) => tracker.showToast(msg)}
                />
              }
            />
          </Routes>
        </main>
      </div>

      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-hairline bg-ivory/95 px-2 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-sm sm:hidden"
      >
        <div className="mx-auto grid max-w-xl grid-cols-4 gap-1">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                [
                  'flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1 text-[11px] font-medium transition-colors',
                  isActive ? activeNavColor : 'text-ink-muted',
                ].join(' ')
              }
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </div>
      </nav>

      <Toast toast={tracker.toast} onDismiss={tracker.dismissToast} />
    </div>
  );
}

export default function App() {
  const auth = useAuth();

  if (auth.configured && auth.loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-linen text-ink-muted">
        <div className="flex items-center gap-2 text-sm">
          <Loader2 className="h-4 w-4 animate-spin text-sage" aria-hidden="true" />
          <span>Loading your tracker…</span>
        </div>
      </div>
    );
  }

  if (auth.configured && !auth.user) {
    return <AuthGate onSignIn={auth.signIn} />;
  }

  return (
    <TrackerShell
      cloudConfigured={auth.configured}
      cloudUserId={auth.user?.uid ?? null}
      userEmail={auth.user?.email ?? null}
      onSignOut={() => {
        void auth.signOut();
      }}
    />
  );
}

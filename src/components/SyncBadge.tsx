import { Cloud, CloudOff, Loader2, AlertCircle } from 'lucide-react';
import type { CloudSyncStatus } from '../lib/cloudSync';

interface SyncBadgeProps {
  status: CloudSyncStatus;
}

export function SyncBadge({ status }: SyncBadgeProps) {
  if (status === 'disabled') {
    return null;
  }

  switch (status) {
    case 'synced':
      return (
        <span
          title="Synced across all your devices"
          className="inline-flex items-center gap-1 rounded-full border border-sage-border bg-sage-soft/70 px-2.5 py-1 text-[11px] font-medium text-sage"
        >
          <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Synced</span>
        </span>
      );
    case 'connecting':
    case 'syncing':
      return (
        <span
          aria-live="polite"
          className="inline-flex items-center gap-1 rounded-full border border-hairline bg-sand/80 px-2.5 py-1 text-[11px] font-medium text-ink-muted"
        >
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          <span>{status === 'connecting' ? 'Connecting…' : 'Syncing…'}</span>
        </span>
      );
    case 'offline':
      return (
        <span
          title="Offline — changes will sync automatically when reconnected"
          className="inline-flex items-center gap-1 rounded-full border border-warning/35 bg-warning-soft px-2.5 py-1 text-[11px] font-medium text-warning"
        >
          <CloudOff className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Offline</span>
        </span>
      );
    case 'error':
      return (
        <span
          title="Cloud sync encountered an error — check Settings"
          className="inline-flex items-center gap-1 rounded-full border border-danger/35 bg-danger-soft px-2.5 py-1 text-[11px] font-medium text-danger"
        >
          <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Sync issue</span>
        </span>
      );
  }
}

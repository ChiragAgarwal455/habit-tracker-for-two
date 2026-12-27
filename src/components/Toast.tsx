import { X } from 'lucide-react';
import type { ToastMessage } from '../hooks/useTracker';

interface ToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export function Toast({ toast, onDismiss }: ToastProps) {
  if (!toast) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl border border-hairline-strong bg-ink px-4 py-3 text-sm text-ivory shadow-[var(--shadow-float)] sm:right-6 sm:bottom-6 sm:left-auto sm:mx-0 sm:min-w-[260px]"
    >
      <span className="min-w-0 truncate">{toast.text}</span>
      <div className="flex shrink-0 items-center gap-2">
        {toast.onUndo && toast.undoLabel && (
          <button
            type="button"
            onClick={() => {
              toast.onUndo?.();
              onDismiss();
            }}
            className="cursor-pointer rounded-md bg-ivory/15 px-2.5 py-1 text-xs font-semibold text-ivory transition-colors hover:bg-ivory/25 focus-visible:ring-2 focus-visible:ring-ivory/60 focus-visible:outline-none"
          >
            {toast.undoLabel}
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="cursor-pointer rounded-md p-1 text-ivory/75 transition-colors hover:bg-ivory/15 hover:text-ivory focus-visible:ring-2 focus-visible:ring-ivory/60 focus-visible:outline-none"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { Lock } from 'lucide-react';
import { APP_CONFIG } from '../config/habits';

interface AuthGateProps {
  onSignIn: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
}

export function AuthGate({ onSignIn }: AuthGateProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError('Enter both email and password.');
      return;
    }
    setSubmitting(true);
    setError(null);
    const result = await onSignIn(email.trim(), password);
    if (!result.ok) {
      setError(result.error ?? 'Could not sign in. Please check your credentials.');
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-linen px-4 py-10 text-ink">
      <div className="w-full max-w-sm rounded-[var(--radius-card)] border border-hairline bg-ivory p-6 shadow-[var(--shadow-card)] sm:p-7">
        <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-2xl bg-sage-soft text-sage">
          <Lock className="h-5 w-5" aria-hidden="true" />
        </div>

        <h1 className="font-display text-2xl font-medium tracking-tight text-ink">
          {APP_CONFIG.title}
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
          Sign in once on this device to keep habits, streaks, and topics synced
          across every phone and laptop.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-3.5">
          <div>
            <label
              htmlFor="auth-email"
              className="mb-1.5 block text-xs font-medium text-ink-muted"
            >
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-hairline-strong bg-ivory px-3 py-2 text-sm text-ink placeholder:text-ink-subtle focus:border-sage focus:outline-none focus-visible:ring-2 focus-visible:ring-sage/35"
            />
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="mb-1.5 block text-xs font-medium text-ink-muted"
            >
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-hairline-strong bg-ivory px-3 py-2 text-sm text-ink focus:border-sage focus:outline-none focus-visible:ring-2 focus-visible:ring-sage/35"
            />
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs text-danger"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="mt-1 min-h-[44px] w-full cursor-pointer rounded-[var(--radius-control)] bg-sage px-4 py-2.5 text-sm font-medium text-ivory transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-sage/50 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <p className="mt-4 text-center text-[11px] leading-relaxed text-ink-subtle">
          Private household tracker · Use the single account created in your Firebase Console.
        </p>
      </div>
    </div>
  );
}

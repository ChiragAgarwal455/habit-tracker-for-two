import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AuthGate } from './AuthGate';

describe('AuthGate', () => {
  it('validates empty fields before calling onSignIn', async () => {
    const user = userEvent.setup();
    const onSignIn = vi.fn().mockResolvedValue({ ok: true });
    render(<AuthGate onSignIn={onSignIn} />);

    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/Enter both email and password/i);
    expect(onSignIn).not.toHaveBeenCalled();
  });

  it('submits trimmed credentials and shows friendly error on failure', async () => {
    const user = userEvent.setup();
    const onSignIn = vi
      .fn()
      .mockResolvedValue({ ok: false, error: 'Incorrect email or password.' });
    render(<AuthGate onSignIn={onSignIn} />);

    await user.type(screen.getByLabelText('Email'), '  us@example.com  ');
    await user.type(screen.getByLabelText('Password'), 'secret123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(onSignIn).toHaveBeenCalledWith('us@example.com', 'secret123');
    expect(screen.getByRole('alert')).toHaveTextContent('Incorrect email or password.');
  });
});

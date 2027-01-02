import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import App from '../App';
import { APP_CONFIG } from '../config/habits';
import { getTodayLocal, shiftDateKey } from '../lib/dates';
import { createEmptyData } from '../lib/storage';

function renderApp() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <App />
    </MemoryRouter>,
  );
}

describe('Daily Check-In (v2)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('opens on today with neutral defaults and 4 checkbox-only habits for Me', () => {
    renderApp();
    expect(screen.getByRole('tab', { name: 'Me' })).toHaveAttribute('aria-selected', 'true');
    expect(within(screen.getByRole('main')).getByText('Today')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next day' })).toBeDisabled();
    expect(screen.getAllByRole('checkbox')).toHaveLength(4);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('supports target slider habits with partial progress (1800 / 2000 = 90%)', async () => {
    const user = userEvent.setup();
    const seed = createEmptyData();
    seed.profiles.primary.habits.push({
      id: 'steps',
      label: 'Steps',
      description: 'Walk daily',
      mode: 'target',
      target: 2000,
      step: 100,
      unit: 'steps',
      hasTopic: false,
    });
    window.localStorage.setItem(APP_CONFIG.storageKey, JSON.stringify(seed));

    renderApp();
    expect(screen.getByText(/of 5 done/i)).toBeInTheDocument();

    const input = screen.getByLabelText('Steps value');
    await user.type(input, '1800');
    await user.tab();

    expect(screen.getByText('1,800 / 2,000 steps')).toBeInTheDocument();
    expect(screen.getAllByText('90%').length).toBeGreaterThanOrEqual(1);
    // Partial progress (> 0) marks the task checked and counts toward streaks.
    expect(screen.getByRole('checkbox', { name: /Steps/i })).toBeChecked();

    const saved = JSON.parse(window.localStorage.getItem(APP_CONFIG.storageKey) ?? '{}');
    expect(saved.entries.primary[getTodayLocal()].steps).toEqual({
      completed: true,
      value: 1800,
    });
  });

  it('auto-checks checkbox habit with topic and guards unchecking with Undo', async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole('tab', { name: 'Her' }));
    const topicInput = screen.getByRole('textbox', { name: /Topic studied/i });
    const rsCheckbox = screen.getByRole('checkbox', {
      name: /Research and statistics study/i,
    });

    await user.type(topicInput, 'Bayesian inference');
    expect(rsCheckbox).toBeChecked();
    await user.click(rsCheckbox);

    const dialog = screen.getByRole('alertdialog', { name: /Confirm removing note/i });
    await user.click(within(dialog).getByRole('button', { name: /Uncheck & remove/i }));
    expect(rsCheckbox).not.toBeChecked();

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(rsCheckbox).toBeChecked();
    expect(topicInput).toHaveValue('Bayesian inference');
  });

  it('saves entries under previous days independently of today', async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByLabelText(/Reading/i));
    await user.click(screen.getByRole('button', { name: 'Previous day' }));
    await user.click(screen.getByLabelText(/Journaling/i));

    const stored = JSON.parse(window.localStorage.getItem(APP_CONFIG.storageKey) ?? '{}');
    expect(stored.entries.primary[getTodayLocal()]).toEqual({ reading: { completed: true } });
    expect(stored.entries.primary[shiftDateKey(getTodayLocal(), -1)]).toEqual({
      journaling: { completed: true },
    });
  });
});

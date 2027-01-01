import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import App from '../App';
import { APP_CONFIG } from '../config/habits';
import { formatDisplayDate, getTodayLocal, shiftDateKey } from '../lib/dates';
import { createEmptyData } from '../lib/storage';

function renderHistory() {
  return render(
    <MemoryRouter initialEntries={['/history']}>
      <App />
    </MemoryRouter>,
  );
}

describe('History Page (Me | Her | Us)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('shows empty state and disables Next month on current month', () => {
    renderHistory();
    expect(screen.getByRole('button', { name: 'Next month' })).toBeDisabled();
    expect(screen.getByText(/No habits logged for Me in this month yet/i)).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Us' })).toBeInTheDocument();
  });

  it('renders separate per-profile history and jumps to Today on date tap', async () => {
    const user = userEvent.setup();
    const todayKey = getTodayLocal();
    const yesterdayKey = shiftDateKey(todayKey, -1);

    const seed = createEmptyData();
    seed.entries.primary[todayKey] = {
      duolingo: { completed: true },
      reading: { completed: true },
    };
    seed.entries.partner[todayKey] = {
      researchStats: { completed: true, topic: 'Confidence intervals' },
    };
    seed.entries.primary[yesterdayKey] = {
      leetcode: { completed: true },
    };
    window.localStorage.setItem(APP_CONFIG.storageKey, JSON.stringify(seed));

    renderHistory();
    const main = within(screen.getByRole('main'));
    expect(main.queryByText(/Confidence intervals/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Her' }));
    expect(main.getByText(/Confidence intervals/i)).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Me' }));
    await user.click(
      main.getByRole('button', {
        name: new RegExp(`${formatDisplayDate(todayKey)}, 2 of 4 done`, 'i'),
      }),
    );

    expect(screen.getByLabelText(/Duolingo/i)).toBeChecked();
    expect(screen.getByLabelText(/Reading/i)).toBeChecked();
  });

  it('shows shared Us comparison tab inside History and switches to profile history on card tap', async () => {
    const user = userEvent.setup();
    const todayKey = getTodayLocal();
    const seed = createEmptyData();
    seed.entries.primary[todayKey] = {
      duolingo: { completed: true },
      leetcode: { completed: true },
      reading: { completed: true },
      journaling: { completed: true },
    };
    seed.entries.partner[todayKey] = {
      exercise: { completed: true },
      eatingHealthy: { completed: true },
      entranceMcqs: { completed: true },
      researchStats: { completed: true, topic: 'Regression' },
    };
    window.localStorage.setItem(APP_CONFIG.storageKey, JSON.stringify(seed));

    renderHistory();
    await user.click(screen.getByRole('tab', { name: 'Us' }));

    expect(screen.getByText('Duo streak')).toBeInTheDocument();
    expect(screen.getByText('Mutual perfect')).toBeInTheDocument();
    expect(screen.getByText('Last 30 days together')).toBeInTheDocument();
    expect(screen.getByText('Month side-by-side')).toBeInTheDocument();

    const sharedStreaks = within(
      screen.getByRole('region', { name: 'Shared streaks summary' }),
    );
    await user.click(sharedStreaks.getByRole('button', { name: /Her/i }));
    expect(screen.getByRole('tab', { name: 'Her' })).toHaveAttribute('aria-selected', 'true');
  });

  it('jumps to Today when clicking a square in the 20-week heatmap', async () => {
    const user = userEvent.setup();
    const targetKey = shiftDateKey(getTodayLocal(), -3);
    const seed = createEmptyData();
    seed.entries.primary[targetKey] = { reading: { completed: true } };
    window.localStorage.setItem(APP_CONFIG.storageKey, JSON.stringify(seed));

    renderHistory();
    const heatmap = within(
      screen.getByRole('region', { name: 'Last 20 weeks activity' }),
    );
    await user.click(
      heatmap.getByRole('button', {
        name: new RegExp(`${formatDisplayDate(targetKey)}: 25%`, 'i'),
      }),
    );

    expect(screen.getByLabelText(/Reading/i)).toBeChecked();
  });
});

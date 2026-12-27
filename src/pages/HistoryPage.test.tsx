import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import App from '../App';
import { APP_CONFIG } from '../config/habits';
import { formatDisplayDate, getMonthParts, getTodayLocal, shiftDateKey, shiftMonth } from '../lib/dates';
import { createEmptyData } from '../lib/storage';

function renderHistory() {
  return render(
    <MemoryRouter initialEntries={['/history']}>
      <App />
    </MemoryRouter>,
  );
}

describe('History Page (Milestone 3)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('shows empty state when no habits are logged for the current month', () => {
    renderHistory();
    expect(screen.getByRole('button', { name: 'Next month' })).toBeDisabled();
    expect(
      screen.getByText(/No habits logged for Me in this month yet/i),
    ).toBeInTheDocument();
  });

  it('renders separate per-profile history and jumps to Today on date tap', async () => {
    const user = userEvent.setup();
    const todayKey = getTodayLocal();
    const yesterdayKey = shiftDateKey(todayKey, -1);

    const seed = createEmptyData();
    seed.entries.primary[yesterdayKey] = {
      duolingo: { completed: true },
      reading: { completed: true },
    };
    seed.entries.partner[todayKey] = {
      researchStats: { completed: true, topic: 'Confidence intervals' },
    };
    window.localStorage.setItem(APP_CONFIG.storageKey, JSON.stringify(seed));

    renderHistory();

    // Check Me's calendar only shows Me's data
    const main = within(screen.getByRole('main'));
    expect(main.queryByText(/Confidence intervals/i)).not.toBeInTheDocument();

    // Switch to Her and verify her topic shows
    await user.click(screen.getByRole('tab', { name: 'Her' }));
    expect(main.getByText(/Confidence intervals/i)).toBeInTheDocument();

    // Switch back to Me and tap yesterday to jump to Today view for correction
    await user.click(screen.getByRole('tab', { name: 'Me' }));
    const yesterdayBtn = main.getByRole('button', {
      name: new RegExp(`${formatDisplayDate(yesterdayKey)}, 2 of 4 done`, 'i'),
    });
    await user.click(yesterdayBtn);

    // Should now be on TodayPage viewing yesterday with Me's saved checks
    expect(screen.getByLabelText(/Duolingo/i)).toBeChecked();
    expect(screen.getByLabelText(/Reading/i)).toBeChecked();
    expect(screen.getByLabelText(/LeetCode/i)).not.toBeChecked();
    expect(screen.getByLabelText(/Journaling/i)).not.toBeChecked();
  });

  it('navigates between months and shows Back to this month pill', async () => {
    const user = userEvent.setup();
    const todayParts = getMonthParts(getTodayLocal());
    const prevParts = shiftMonth(todayParts.year, todayParts.monthIndex, -1);
    const prevDateKey = `${prevParts.year}-${String(prevParts.monthIndex + 1).padStart(2, '0')}-15`;

    const seed = createEmptyData();
    seed.entries.primary[prevDateKey] = { leetcode: { completed: true } };
    window.localStorage.setItem(APP_CONFIG.storageKey, JSON.stringify(seed));

    renderHistory();
    await user.click(screen.getByRole('button', { name: 'Previous month' }));

    expect(screen.getByRole('button', { name: 'Next month' })).toBeEnabled();
    expect(screen.getByRole('button', { name: /Back to this month/i })).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Logged days this month' })).getByText(
        'LeetCode',
      ),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Back to this month/i }));
    expect(screen.getByRole('button', { name: 'Next month' })).toBeDisabled();
  });

  it('displays per-habit gentle consistency with 1-day grace and milestones only in History', async () => {
    const user = userEvent.setup();
    const todayKey = getTodayLocal();
    const seed = createEmptyData();
    // 7 completed days with 1 single-day gap inside the last 7 days (days -7..-2 plus today)
    for (const offset of [-7, -6, -5, -4, -3, -2, 0]) {
      seed.entries.primary[shiftDateKey(todayKey, offset)] = {
        duolingo: { completed: true },
      };
    }
    window.localStorage.setItem(APP_CONFIG.storageKey, JSON.stringify(seed));

    renderHistory();
    const summary = within(
      screen.getByRole('region', { name: 'Profile monthly summary' }),
    );
    expect(summary.getByText('Live streak')).toBeInTheDocument();
    expect(summary.getAllByText('7')).toHaveLength(2);
    expect(summary.getByText('best 7d · grace')).toBeInTheDocument();
    expect(summary.getByText(/7\/108 ticks/i)).toBeInTheDocument();

    const consistency = within(
      screen.getByRole('region', { name: 'Gentle consistency' }),
    );
    expect(consistency.getByText('Habit rhythm')).toBeInTheDocument();
    expect(consistency.getByText(/7\/28 days/i)).toBeInTheDocument();
    expect(consistency.getByText('7-day mark')).toBeInTheDocument();
    expect(consistency.getByText(/best run 7/i)).toBeInTheDocument();
    expect(consistency.getByText(/7 days total/i)).toBeInTheDocument();

    // Toggle to 7d mode
    await user.click(consistency.getByRole('tab', { name: '7d' }));
    expect(consistency.getByText(/6\/7 days/i)).toBeInTheDocument();

    // Activity heatmap renders 20 weeks and tapping today jumps to Today view
    const heatmap = within(
      screen.getByRole('region', { name: 'Last 20 weeks activity' }),
    );
    expect(heatmap.getByText(/Last 20 weeks, inked daily/i)).toBeInTheDocument();

    // Switching to Her keeps metrics isolated
    await user.click(screen.getByRole('tab', { name: 'Her' }));
    const herConsistency = within(
      screen.getByRole('region', { name: 'Gentle consistency' }),
    );
    expect(herConsistency.queryByText('7-day mark')).not.toBeInTheDocument();
    expect(herConsistency.getAllByText(/0\/7 days/i)).toHaveLength(4);

    // Today remains completely minimal without consistency metrics
    await user.click(screen.getAllByRole('link', { name: 'Today' })[0]);
    expect(screen.queryByText('Habit rhythm')).not.toBeInTheDocument();
    expect(screen.queryByText('7-day mark')).not.toBeInTheDocument();
    expect(screen.queryByText('Last 20 weeks, inked daily')).not.toBeInTheDocument();
  });

  it('jumps to Today view when clicking a square in the 20-week heatmap', async () => {
    const user = userEvent.setup();
    const todayKey = getTodayLocal();
    const targetKey = shiftDateKey(todayKey, -3);
    const seed = createEmptyData();
    seed.entries.primary[targetKey] = { reading: { completed: true } };
    window.localStorage.setItem(APP_CONFIG.storageKey, JSON.stringify(seed));

    renderHistory();
    const heatmap = within(
      screen.getByRole('region', { name: 'Last 20 weeks activity' }),
    );
    await user.click(
      heatmap.getByRole('button', {
        name: new RegExp(`${formatDisplayDate(targetKey)}: 1 of 4 done`, 'i'),
      }),
    );

    expect(screen.getByLabelText(/Reading/i)).toBeChecked();
  });
});

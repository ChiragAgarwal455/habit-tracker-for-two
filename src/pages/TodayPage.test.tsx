import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import App from '../App';
import { APP_CONFIG } from '../config/habits';
import { getTodayLocal, shiftDateKey } from '../lib/dates';

function renderApp() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <App />
    </MemoryRouter>,
  );
}

describe('Daily Check-In (Milestone 2)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('opens on today with neutral defaults and 4 checkbox-only habits for Me', () => {
    renderApp();
    expect(screen.getByRole('tab', { name: 'Me' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByRole('tab', { name: 'Her' })).toHaveAttribute(
      'aria-selected',
      'false',
    );
    expect(within(screen.getByRole('main')).getByText('Today')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next day' })).toBeDisabled();

    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes).toHaveLength(4);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.getByText('0')).toBeInTheDocument();
  });

  it('switches profiles cleanly and keeps habits strictly separated', async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByLabelText(/Duolingo/i));
    expect(screen.getByLabelText(/Duolingo/i)).toBeChecked();

    await user.click(screen.getByRole('tab', { name: 'Her' }));
    expect(screen.getAllByRole('checkbox')).toHaveLength(4);
    // Exactly one free-text input, on Research and statistics study only.
    const topicInputs = screen.getAllByRole('textbox');
    expect(topicInputs).toHaveLength(1);
    expect(topicInputs[0]).toHaveValue('');

    // None of Her habits should be checked from Me's check-in.
    for (const box of screen.getAllByRole('checkbox')) {
      expect(box).not.toBeChecked();
    }

    await user.click(screen.getByLabelText(/Exercise/i));
    expect(screen.getByLabelText(/Exercise/i)).toBeChecked();

    await user.click(screen.getByRole('tab', { name: 'Me' }));
    expect(screen.getByLabelText(/Duolingo/i)).toBeChecked();
    expect(screen.getByLabelText(/LeetCode/i)).not.toBeChecked();
  });

  it('auto-checks research and statistics when entering a topic and persists across reload', async () => {
    const user = userEvent.setup();
    const { unmount } = renderApp();

    await user.click(screen.getByRole('tab', { name: 'Her' }));
    const topicInput = screen.getByRole('textbox', { name: /Topic studied/i });
    const rsCheckbox = screen.getByRole('checkbox', {
      name: /Research and statistics study/i,
    });

    await user.type(topicInput, 'Linear regression');
    expect(rsCheckbox).toBeChecked();
    expect(topicInput).toBeVisible();
    // Blur to flush save immediately.
    await user.tab();

    const stored = JSON.parse(
      window.localStorage.getItem(APP_CONFIG.storageKey) ?? '{}',
    );
    const todayKey = getTodayLocal();
    expect(stored.entries.partner[todayKey].researchStats).toEqual({
      completed: true,
      topic: 'Linear regression',
    });

    unmount();
    renderApp();
    expect(screen.getByRole('checkbox', { name: /Research and statistics study/i })).toBeChecked();
    expect(screen.getByRole('textbox', { name: /Topic studied/i })).toHaveValue(
      'Linear regression',
    );
  });

  it('saves checking research and statistics without a topic and creates no placeholder', async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole('tab', { name: 'Her' }));
    const rsCheckbox = screen.getByRole('checkbox', {
      name: /Research and statistics study/i,
    });
    await user.click(rsCheckbox);
    expect(rsCheckbox).toBeChecked();
    expect(screen.getByRole('textbox', { name: /Topic studied/i })).toHaveValue('');

    const stored = JSON.parse(
      window.localStorage.getItem(APP_CONFIG.storageKey) ?? '{}',
    );
    const todayKey = getTodayLocal();
    expect(stored.entries.partner[todayKey].researchStats).toEqual({
      completed: true,
    });
    expect(stored.entries.partner[todayKey].researchStats.topic).toBeUndefined();
  });

  it('guards unchecking when a topic is saved and allows undo', async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole('tab', { name: 'Her' }));
    const topicInput = screen.getByRole('textbox', { name: /Topic studied/i });
    const rsCheckbox = screen.getByRole('checkbox', {
      name: /Research and statistics study/i,
    });

    await user.type(topicInput, 'Bayesian inference');
    await user.click(rsCheckbox);

    // Inline confirmation appears; checkbox stays checked until confirmed.
    const dialog = screen.getByRole('alertdialog', {
      name: /Confirm removing topic/i,
    });
    expect(rsCheckbox).toBeChecked();
    await user.click(within(dialog).getByRole('button', { name: /Uncheck & remove/i }));

    expect(rsCheckbox).not.toBeChecked();
    expect(topicInput).toHaveValue('');

    // Undo restores both checkbox and topic.
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(rsCheckbox).toBeChecked();
    expect(topicInput).toHaveValue('Bayesian inference');
  });

  it('saves entries under previous days independently of today', async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByLabelText(/Reading/i));
    await user.click(screen.getByRole('button', { name: 'Previous day' }));

    expect(screen.getByText('Yesterday')).toBeInTheDocument();
    expect(screen.getByLabelText(/Reading/i)).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Next day' })).toBeEnabled();

    await user.click(screen.getByLabelText(/Journaling/i));

    const stored = JSON.parse(
      window.localStorage.getItem(APP_CONFIG.storageKey) ?? '{}',
    );
    const todayKey = getTodayLocal();
    const yesterdayKey = shiftDateKey(todayKey, -1);

    expect(stored.entries.primary[todayKey]).toEqual({
      reading: { completed: true },
    });
    expect(stored.entries.primary[yesterdayKey]).toEqual({
      journaling: { completed: true },
    });

    await user.click(screen.getByRole('button', { name: /Jump back to Today/i }));
    expect(within(screen.getByRole('main')).getByText('Today')).toBeInTheDocument();
    expect(screen.getByLabelText(/Reading/i)).toBeChecked();
    expect(screen.getByLabelText(/Journaling/i)).not.toBeChecked();
  });
});

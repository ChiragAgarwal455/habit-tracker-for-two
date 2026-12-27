import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import App from '../App';
import { APP_CONFIG } from '../config/habits';
import { formatTopicDate } from '../lib/dates';
import { createEmptyData } from '../lib/storage';

function renderTopics() {
  return render(
    <MemoryRouter initialEntries={['/topics']}>
      <App />
    </MemoryRouter>,
  );
}

describe('Topics Studied Page (Milestone 4)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('shows a clean empty state without suggesting any topics', () => {
    renderTopics();
    expect(screen.getByText('No topics recorded yet')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: /Recorded study topics/i })).not.toBeInTheDocument();
  });

  it('lists user-entered topics newest-first and preserves duplicate topic names across dates', () => {
    const seed = createEmptyData();
    seed.entries.partner['2026-12-20'] = {
      researchStats: { completed: true, topic: 'Chi-square test' },
    };
    seed.entries.partner['2026-12-25'] = {
      researchStats: { completed: true, topic: 'Sampling bias' },
    };
    seed.entries.partner['2026-12-27'] = {
      researchStats: { completed: true, topic: 'Chi-square test' },
    };
    // Completed day without a topic must not create a placeholder row.
    seed.entries.partner['2026-12-22'] = {
      researchStats: { completed: true },
    };
    window.localStorage.setItem(APP_CONFIG.storageKey, JSON.stringify(seed));

    renderTopics();
    const list = screen.getByRole('list', { name: /Recorded study topics/i });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent(formatTopicDate('2026-12-27'));
    expect(items[0]).toHaveTextContent('Chi-square test');
    expect(items[1]).toHaveTextContent(formatTopicDate('2026-12-25'));
    expect(items[1]).toHaveTextContent('Sampling bias');
    expect(items[2]).toHaveTextContent(formatTopicDate('2026-12-20'));
    expect(items[2]).toHaveTextContent('Chi-square test');
    expect(screen.getByText('3 entries')).toBeInTheDocument();
  });

  it('edits an accidental topic entry inline and persists it to localStorage', async () => {
    const user = userEvent.setup();
    const seed = createEmptyData();
    seed.entries.partner['2026-12-27'] = {
      researchStats: { completed: true, topic: 'Typo topc' },
    };
    window.localStorage.setItem(APP_CONFIG.storageKey, JSON.stringify(seed));

    renderTopics();
    await user.click(
      screen.getByRole('button', {
        name: new RegExp(`Edit topic for ${formatTopicDate('2026-12-27')}`, 'i'),
      }),
    );

    const input = screen.getByRole('textbox', {
      name: new RegExp(`Edit topic text for ${formatTopicDate('2026-12-27')}`, 'i'),
    });
    await user.clear(input);
    await user.type(input, 'Factor analysis');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByText('Factor analysis')).toBeInTheDocument();
    const saved = JSON.parse(
      window.localStorage.getItem(APP_CONFIG.storageKey) ?? '{}',
    );
    expect(saved.entries.partner['2026-12-27'].researchStats).toEqual({
      completed: true,
      topic: 'Factor analysis',
    });
  });

  it('prevents saving an empty topic when editing', async () => {
    const user = userEvent.setup();
    const seed = createEmptyData();
    seed.entries.partner['2026-12-27'] = {
      researchStats: { completed: true, topic: 'ANOVA' },
    };
    window.localStorage.setItem(APP_CONFIG.storageKey, JSON.stringify(seed));

    renderTopics();
    await user.click(
      screen.getByRole('button', {
        name: new RegExp(`Edit topic for ${formatTopicDate('2026-12-27')}`, 'i'),
      }),
    );
    const input = screen.getByRole('textbox');
    await user.clear(input);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/Enter a topic name/i);
  });

  it('supports deleting topic while keeping completion checked, plus undo', async () => {
    const user = userEvent.setup();
    const seed = createEmptyData();
    seed.entries.partner['2026-12-27'] = {
      researchStats: { completed: true, topic: 'Accidental entry' },
    };
    window.localStorage.setItem(APP_CONFIG.storageKey, JSON.stringify(seed));

    renderTopics();
    await user.click(
      screen.getByRole('button', {
        name: new RegExp(`Delete topic for ${formatTopicDate('2026-12-27')}`, 'i'),
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Remove topic only' }));

    expect(screen.getByText('No topics recorded yet')).toBeInTheDocument();
    let saved = JSON.parse(
      window.localStorage.getItem(APP_CONFIG.storageKey) ?? '{}',
    );
    expect(saved.entries.partner['2026-12-27'].researchStats).toEqual({
      completed: true,
    });

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByText('Accidental entry')).toBeInTheDocument();
    saved = JSON.parse(window.localStorage.getItem(APP_CONFIG.storageKey) ?? '{}');
    expect(saved.entries.partner['2026-12-27'].researchStats).toEqual({
      completed: true,
      topic: 'Accidental entry',
    });
  });

  it('supports removing topic and unchecking the day together', async () => {
    const user = userEvent.setup();
    const seed = createEmptyData();
    seed.entries.partner['2026-12-27'] = {
      researchStats: { completed: true, topic: 'Wrong day topic' },
    };
    window.localStorage.setItem(APP_CONFIG.storageKey, JSON.stringify(seed));

    renderTopics();
    await user.click(
      screen.getByRole('button', {
        name: new RegExp(`Delete topic for ${formatTopicDate('2026-12-27')}`, 'i'),
      }),
    );
    await user.click(screen.getByRole('button', { name: /Remove & uncheck day/i }));

    const saved = JSON.parse(
      window.localStorage.getItem(APP_CONFIG.storageKey) ?? '{}',
    );
    expect(saved.entries.partner['2026-12-27']).toBeUndefined();
  });

  it('opens the exact date under Her profile when clicking a topic date', async () => {
    const user = userEvent.setup();
    const seed = createEmptyData();
    seed.activeProfileId = 'primary';
    seed.entries.partner['2026-12-25'] = {
      researchStats: { completed: true, topic: 'Correlation' },
    };
    window.localStorage.setItem(APP_CONFIG.storageKey, JSON.stringify(seed));

    renderTopics();
    await user.click(
      screen.getByRole('button', {
        name: new RegExp(`Open ${formatTopicDate('2026-12-25')} in Today view`, 'i'),
      }),
    );

    expect(screen.getByRole('tab', { name: 'Her' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByRole('textbox', { name: /Topic studied/i })).toHaveValue(
      'Correlation',
    );
  });
});

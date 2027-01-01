import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import App from '../App';
import { APP_CONFIG } from '../config/habits';
import { formatTopicDate } from '../lib/dates';
import { createEmptyData } from '../lib/storage';

function renderNotes() {
  return render(
    <MemoryRouter initialEntries={['/topics']}>
      <App />
    </MemoryRouter>,
  );
}

describe('Notes Page (collapsible folders)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('shows empty state with link to Manage Habits when profile has no note folders', () => {
    renderNotes();
    expect(screen.getByText('No note folders yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Manage Habits' })).toBeInTheDocument();
  });

  it('expands collapsible folders per habit, keeps archived folders intact, and supports edit/delete/undo', async () => {
    const user = userEvent.setup();
    const seed = createEmptyData();
    seed.activeProfileId = 'partner';
    seed.profiles.partner.habits.push({
      id: 'archivedStudy',
      label: 'Old Seminar',
      description: '',
      mode: 'checkbox',
      hasTopic: true,
      archived: true,
    });
    seed.entries.partner['2026-12-27'] = {
      researchStats: { completed: true, topic: 'Chi-square test' },
      archivedStudy: { completed: true, topic: 'Saved seminar note' },
    };
    window.localStorage.setItem(APP_CONFIG.storageKey, JSON.stringify(seed));

    renderNotes();
    // Both folders appear cleanly segregated (2 folders -> collapsed by default)
    const rsToggle = screen.getByRole('button', {
      name: /Research and statistics study/i,
    });
    const oldToggle = screen.getByRole('button', { name: /Old Seminar/i });
    expect(screen.getByText('Archived')).toBeInTheDocument();

    await user.click(rsToggle);
    expect(screen.getByText('Chi-square test')).toBeInTheDocument();

    await user.click(oldToggle);
    expect(screen.getByText('Saved seminar note')).toBeInTheDocument();

    // Edit note inside Research folder
    await user.click(
      screen.getByRole('button', {
        name: new RegExp(`Edit note for Research and statistics study on ${formatTopicDate('2026-12-27')}`, 'i'),
      }),
    );
    const input = screen.getByDisplayValue('Chi-square test');
    await user.clear(input);
    await user.type(input, 'Factor analysis');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Factor analysis')).toBeInTheDocument();

    // Delete keeping completion + Undo
    await user.click(
      screen.getByRole('button', {
        name: new RegExp(`Delete note for Research and statistics study on ${formatTopicDate('2026-12-27')}`, 'i'),
      }),
    );
    const dialog = screen.getByRole('alertdialog', { name: /Confirm deleting note/i });
    await user.click(within(dialog).getByRole('button', { name: 'Remove note only' }));
    expect(screen.queryByText('Factor analysis')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByText('Factor analysis')).toBeInTheDocument();
  });
});

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { APP_CONFIG } from '../config/habits';
import { createEmptyData, serializeBackup } from '../lib/storage';

function renderSettings() {
  return render(
    <MemoryRouter initialEntries={['/settings']}>
      <App />
    </MemoryRouter>,
  );
}

function makeJsonFile(content: string, name = 'backup.json'): File {
  const file = new File([content], name, { type: 'application/json' });
  Object.defineProperty(file, 'text', {
    value: () => Promise.resolve(content),
  });
  return file;
}

describe('Settings Page (Milestone 5)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('renames both profiles and persists across views', async () => {
    const user = userEvent.setup();
    renderSettings();

    const first = screen.getByLabelText('First profile name');
    const second = screen.getByLabelText('Second profile name');

    await user.clear(first);
    await user.type(first, 'Chirag');
    await user.clear(second);
    await user.type(second, 'Maya');
    await user.click(screen.getByRole('button', { name: /Save names/i }));

    const saved = JSON.parse(
      window.localStorage.getItem(APP_CONFIG.storageKey) ?? '{}',
    );
    expect(saved.profiles.primary.name).toBe('Chirag');
    expect(saved.profiles.partner.name).toBe('Maya');

    await user.click(screen.getAllByRole('link', { name: 'Today' })[0]);
    expect(screen.getByRole('tab', { name: 'Chirag' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Maya' })).toBeInTheDocument();
  });

  it('records lastBackupAt when exporting a JSON backup', async () => {
    const user = userEvent.setup();
    const createObjectURL = vi.fn(() => 'blob:mock-url');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL });
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    renderSettings();
    expect(screen.getByText('No backup downloaded yet')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Export JSON/i }));

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('No backup downloaded yet')).not.toBeInTheDocument();

    clickSpy.mockRestore();
    vi.unstubAllGlobals();
  });

  it('shows validation error on invalid JSON import without altering saved data', async () => {
    const user = userEvent.setup();
    const seed = createEmptyData();
    seed.profiles.primary.name = 'KeepMe';
    window.localStorage.setItem(APP_CONFIG.storageKey, JSON.stringify(seed));

    renderSettings();
    const fileInput = screen.getByLabelText(/Import JSON/i);
    await user.upload(fileInput, makeJsonFile('{bad json', 'broken.json'));

    expect(screen.getByRole('alert')).toHaveTextContent(/not valid JSON/i);
    const saved = JSON.parse(
      window.localStorage.getItem(APP_CONFIG.storageKey) ?? '{}',
    );
    expect(saved.profiles.primary.name).toBe('KeepMe');
  });

  it('previews a valid backup and supports merging without losing existing entries', async () => {
    const user = userEvent.setup();
    const current = createEmptyData();
    current.entries.primary['2026-12-26'] = { duolingo: { completed: true } };
    window.localStorage.setItem(APP_CONFIG.storageKey, JSON.stringify(current));

    const incoming = createEmptyData();
    incoming.entries.partner['2026-12-27'] = {
      researchStats: { completed: true, topic: 'T-test' },
    };

    renderSettings();
    const fileInput = screen.getByLabelText(/Import JSON/i);
    await user.upload(
      fileInput,
      makeJsonFile(serializeBackup(incoming), 'partner-backup.json'),
    );

    const preview = screen.getByRole('region', { name: /Backup import preview/i });
    expect(within(preview).getByText(/1 topic/i)).toBeInTheDocument();
    await user.click(within(preview).getByRole('button', { name: /Merge with existing/i }));

    const saved = JSON.parse(
      window.localStorage.getItem(APP_CONFIG.storageKey) ?? '{}',
    );
    expect(saved.entries.primary['2026-12-26'].duolingo).toEqual({ completed: true });
    expect(saved.entries.partner['2026-12-27'].researchStats).toEqual({
      completed: true,
      topic: 'T-test',
    });
  });

  it('requires explicit confirmation before clearing all local data', async () => {
    const user = userEvent.setup();
    const seed = createEmptyData();
    seed.entries.primary['2026-12-27'] = { reading: { completed: true } };
    window.localStorage.setItem(APP_CONFIG.storageKey, JSON.stringify(seed));

    renderSettings();
    await user.click(screen.getByRole('button', { name: /Clear all local data/i }));
    const dialog = screen.getByRole('alertdialog', { name: /Confirm clearing all data/i });
    await user.click(within(dialog).getByRole('button', { name: /Yes, clear all data/i }));

    const saved = JSON.parse(
      window.localStorage.getItem(APP_CONFIG.storageKey) ?? '{}',
    );
    expect(saved.entries.primary).toEqual({});
    expect(saved.entries.partner).toEqual({});
  });

  it('edits habit labels and goals in Settings without losing history and resets cleanly', async () => {
    const user = userEvent.setup();
    const seed = createEmptyData();
    seed.entries.primary['2026-12-27'] = {
      reading: { completed: true },
    };
    window.localStorage.setItem(APP_CONFIG.storageKey, JSON.stringify(seed));

    renderSettings();
    const habitsSection = within(
      screen.getByRole('region', { name: 'Edit Habits' }),
    );
    const readingName = habitsSection.getByDisplayValue('Reading');
    const readingGoal = habitsSection.getByDisplayValue('At least one page before bed');

    await user.clear(readingName);
    await user.type(readingName, 'Evening Reading');
    await user.clear(readingGoal);
    await user.type(readingGoal, '15 minutes before sleep');
    await user.click(habitsSection.getByRole('button', { name: /Save habits/i }));

    // Existing completion history stays intact and Today displays the custom name & goal.
    await user.click(screen.getAllByRole('link', { name: 'Today' })[0]);
    expect(screen.getByText('Evening Reading')).toBeInTheDocument();
    expect(screen.getByText('15 minutes before sleep')).toBeInTheDocument();

    // Reset defaults restores original label/goal while keeping history intact.
    await user.click(screen.getAllByRole('link', { name: 'Settings' })[0]);
    await user.click(screen.getByRole('button', { name: /Reset defaults/i }));
    await user.click(screen.getAllByRole('link', { name: 'Today' })[0]);
    expect(screen.getByText('Reading')).toBeInTheDocument();
    expect(screen.getByText('At least one page before bed')).toBeInTheDocument();

    const saved = JSON.parse(
      window.localStorage.getItem(APP_CONFIG.storageKey) ?? '{}',
    );
    expect(saved.entries.primary['2026-12-27'].reading).toEqual({ completed: true });
  });
});

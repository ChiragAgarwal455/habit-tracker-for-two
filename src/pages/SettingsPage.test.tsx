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

describe('Settings Page (Manage Habits + Backup + Reset)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('renames both profiles and persists across views', async () => {
    const user = userEvent.setup();
    renderSettings();

    await user.clear(screen.getByLabelText('First profile name'));
    await user.type(screen.getByLabelText('First profile name'), 'Chirag');
    await user.clear(screen.getByLabelText('Second profile name'));
    await user.type(screen.getByLabelText('Second profile name'), 'Maya');
    await user.click(screen.getByRole('button', { name: /Save names/i }));

    await user.click(screen.getAllByRole('link', { name: 'Today' })[0]);
    expect(screen.getByRole('tab', { name: 'Chirag' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Maya' })).toBeInTheDocument();
  });

  it('adds a custom slider + note habit, updates Today and Notes, and archives cleanly', async () => {
    const user = userEvent.setup();
    renderSettings();

    await user.click(screen.getByRole('button', { name: /Add habit/i }));
    await user.type(screen.getByLabelText('Name'), 'Walking');
    await user.type(screen.getByLabelText('Goal / subtitle'), 'Evening stroll');
    await user.click(screen.getByRole('button', { name: /Slider & target/i }));
    await user.click(
      screen.getByLabelText(/Include text \/ topic field/i),
    );
    await user.click(screen.getByRole('button', { name: 'Add habit' }));

    // Today now shows 5 habits with slider + note input for Walking
    await user.click(screen.getAllByRole('link', { name: 'Today' })[0]);
    expect(screen.getByText(/of 5 done/i)).toBeInTheDocument();
    expect(screen.getByRole('slider', { name: /Walking slider/i })).toBeInTheDocument();

    // Notes page now shows Me's Walking folder
    await user.click(screen.getAllByRole('link', { name: 'Notes' })[0]);
    expect(screen.getByText('Walking')).toBeInTheDocument();

    // Archive Walking in Settings -> Today drops back to 4
    await user.click(screen.getAllByRole('link', { name: 'Settings' })[0]);
    await user.click(screen.getByRole('button', { name: /^Walking/i }));
    await user.click(screen.getByRole('button', { name: 'Archive' }));
    await user.click(screen.getAllByRole('link', { name: 'Today' })[0]);
    expect(screen.getByText(/of 4 done/i)).toBeInTheDocument();
  });

  it('records lastBackupAt when exporting JSON', async () => {
    const user = userEvent.setup();
    const createObjectURL = vi.fn(() => 'blob:mock-url');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL });
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    renderSettings();
    await user.click(screen.getByRole('button', { name: /Export JSON/i }));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('No backup downloaded yet')).not.toBeInTheDocument();

    clickSpy.mockRestore();
    vi.unstubAllGlobals();
  });

  it('rejects invalid JSON import and merges valid v2 backups cleanly', async () => {
    const user = userEvent.setup();
    const current = createEmptyData();
    current.entries.primary['2026-12-26'] = { duolingo: { completed: true } };
    window.localStorage.setItem(APP_CONFIG.storageKey, JSON.stringify(current));

    renderSettings();
    await user.upload(
      screen.getByLabelText(/Import JSON/i),
      makeJsonFile('{bad json', 'broken.json'),
    );
    expect(screen.getByRole('alert')).toHaveTextContent(/not valid JSON/i);

    const incoming = createEmptyData();
    incoming.entries.partner['2026-12-27'] = {
      researchStats: { completed: true, topic: 'T-test' },
    };
    await user.upload(
      screen.getByLabelText(/Import JSON/i),
      makeJsonFile(serializeBackup(incoming), 'partner-backup.json'),
    );

    const preview = screen.getByRole('region', { name: /Backup import preview/i });
    expect(within(preview).getByText(/1 note total/i)).toBeInTheDocument();
    await user.click(within(preview).getByRole('button', { name: /Merge with existing/i }));

    const saved = JSON.parse(window.localStorage.getItem(APP_CONFIG.storageKey) ?? '{}');
    expect(saved.entries.primary['2026-12-26'].duolingo).toEqual({ completed: true });
    expect(saved.entries.partner['2026-12-27'].researchStats).toEqual({
      completed: true,
      topic: 'T-test',
    });
  });
});

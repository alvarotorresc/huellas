import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeApi } from '../../testing/fake-api';
import { me, openReport } from '../../testing/fixtures';
import { router, setQuery } from '../../testing/navigation';
import { renderWithTexts } from '../../testing/render';
import { forgetCheck, signedIn } from '../account/useSession';
import { SaveButton } from './SaveButton';
import { SavedScreen } from './SavedScreen';

vi.mock('next/navigation', () => import('../../testing/navigation'));

const LIST = 'GET /api/v1/saved-reports';
const SAVE = 'PUT /api/v1/saved-reports/L-7K2QX';
const REMOVE = 'DELETE /api/v1/saved-reports/L-7K2QX';
const savedAt = '2026-12-22T10:00:00.000Z';
const open = { report: openReport, savedAt };
const ended = { report: { code: 'L-8M3RT', name: 'Nala' }, outcome: 'FOUND', savedAt };

const routes = (extra: Parameters<typeof fakeApi>[0] = {}) => ({
  'GET /api/v1/me': { data: me },
  [LIST]: { data: [open, ended] },
  [SAVE]: { status: 204 },
  [REMOVE]: { status: 204 },
  ...extra,
});
const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  signedIn(me);
  forgetCheck();
  setQuery('');
});
afterEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

describe('the saved reports', () => {
  it('should list the open ones and say how the others ended', async () => {
    fakeApi(routes());
    renderWithTexts(<SavedScreen />);

    expect((await screen.findByRole('link', { name: /Toby/ })).getAttribute('href')).toBe(
      '/es/L-7K2QX',
    );
    expect(screen.getByRole('link', { name: /Nala/ }).textContent).toContain('Ya está en casa');
  });

  it('should take one off the list', async () => {
    const api = fakeApi(routes());
    renderWithTexts(<SavedScreen />);

    await userEvent.click(await screen.findByRole('button', { name: 'Quitar a Toby' }));

    await waitFor(() => expect(api.of(REMOVE)).toHaveLength(1));
    expect(screen.queryByRole('link', { name: /Toby/ })).toBeNull();
    expect(screen.getByRole('link', { name: /Nala/ })).toBeTruthy();
  });

  it('should save what was asked for before signing in, once', async () => {
    const api = fakeApi(routes({ [LIST]: { data: [] } }));
    setQuery('add=L-7K2QX');
    renderWithTexts(<SavedScreen />);

    await waitFor(() => expect(api.of(SAVE)).toHaveLength(1));
    expect(router.replace).toHaveBeenCalledWith('/es/saved');
    expect(await screen.findByText(/Todavía no has guardado/)).toBeTruthy();
  });

  it('should ask to sign in first', () => {
    localStorage.clear();
    renderWithTexts(<SavedScreen />);

    expect(screen.getByLabelText('Tu correo')).toBeTruthy();
  });
});

describe('the button to save a report', () => {
  it('should lead somebody without an account to sign in and save it', () => {
    localStorage.clear();
    renderWithTexts(<SaveButton code="L-7K2QX" />);

    expect(screen.getByRole('link', { name: 'Guardar' }).getAttribute('href')).toBe(
      '/es/saved?add=L-7K2QX',
    );
  });

  it('should show what is saved and change it, undoing what the API refuses', async () => {
    const api = fakeApi(routes({ [REMOVE]: { error: 'INTERNAL_ERROR', status: 500 } }));
    renderWithTexts(<SaveButton code="L-7K2QX" />);

    const button = await screen.findByRole('button', { name: 'Guardado' });
    expect(button.getAttribute('aria-pressed')).toBe('true');
    await press('Guardado');

    await waitFor(() => expect(api.of(REMOVE)).toHaveLength(1));
    expect(await screen.findByRole('button', { name: 'Guardado' })).toBeTruthy();
    expect(screen.getByRole('alert').textContent).not.toBe('');
  });

  it('should save one that was not', async () => {
    const api = fakeApi(routes({ [LIST]: { data: [] } }));
    renderWithTexts(<SaveButton code="L-7K2QX" />);

    await userEvent.click(await screen.findByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(api.of(SAVE)).toHaveLength(1));
    expect(screen.getByRole('button', { name: 'Guardado' })).toBeTruthy();
  });
});

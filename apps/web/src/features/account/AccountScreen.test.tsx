import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readStored, writeStored } from '../../api/storage';
import { fakeApi } from '../../testing/fake-api';
import { me } from '../../testing/fixtures';
import { renderWithTexts } from '../../testing/render';
import { AccountScreen } from './AccountScreen';
import { forgetCheck, signedIn } from './useSession';

vi.mock('next/navigation', () => import('../../testing/navigation'));

const SESSIONS = 'GET /api/v1/me/sessions';
const here = {
  id: '01890000-0000-7000-8000-0000000000e1',
  platform: 'WEB',
  deviceLabel: null,
  originLabel: 'Chrome · Linux',
  lastUsedAt: '2026-12-22T10:00:00.000Z',
  current: true,
};
const there = {
  ...here,
  id: '01890000-0000-7000-8000-0000000000e2',
  originLabel: 'Firefox · Windows',
  current: false,
};

const routes = (extra: Parameters<typeof fakeApi>[0] = {}) => ({
  'GET /api/v1/me': { data: me },
  [SESSIONS]: { data: [here, there] },
  'POST /api/v1/auth/reauth/code': { status: 202, data: {} },
  'POST /api/v1/auth/reauth/verify': { status: 204 },
  ...extra,
});

const press = async (name: string) => userEvent.click(await screen.findByRole('button', { name }));
const typeCode = async () =>
  userEvent.type(await screen.findByLabelText('Código de 6 cifras'), '123456');

beforeEach(() => {
  signedIn(me);
  forgetCheck();
});
afterEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

describe('the account', () => {
  it('should lead to what is not on the bar of a phone', async () => {
    fakeApi(routes());
    renderWithTexts(<AccountScreen />);

    const places = await screen.findByRole('navigation', { name: 'Tus cosas' });
    expect([...places.querySelectorAll('a')].map((link) => link.getAttribute('href'))).toEqual([
      '/es/zones',
      '/es/saved',
      '/es/shelters',
      '/es/panel',
    ]);
  });

  it('should close another session, or all the others', async () => {
    const api = fakeApi(
      routes({
        'DELETE /api/v1/me/sessions/01890000-0000-7000-8000-0000000000e2': { status: 204 },
        'DELETE /api/v1/me/sessions': { status: 204 },
        [SESSIONS]: [{ data: [here, there] }, { data: [here, there] }, { data: [here] }],
      }),
    );
    renderWithTexts(<AccountScreen />);

    expect(await screen.findByText('Firefox · Windows')).toBeTruthy();
    await press('Cerrar');
    await waitFor(() =>
      expect(
        api.of('DELETE /api/v1/me/sessions/01890000-0000-7000-8000-0000000000e2'),
      ).toHaveLength(1),
    );
    await press('Cerrar las demás');

    await waitFor(() => expect(screen.queryByText('Firefox · Windows')).toBeNull());
    expect(api.of('DELETE /api/v1/me/sessions')).toHaveLength(1);
  });

  it('should change the email after proving who it is, with a code to the new one', async () => {
    const api = fakeApi(
      routes({
        'POST /api/v1/me/email': { status: 202, data: {} },
        'POST /api/v1/me/email/confirm': { data: { ...me, email: 'new@example.test' } },
      }),
    );
    renderWithTexts(<AccountScreen />);

    await press('Cambiar el correo');
    await press('Mandadme el código');
    await typeCode();
    await userEvent.type(await screen.findByLabelText('Correo nuevo'), 'new@example.test');
    await press('Mandadme un código');
    await typeCode();

    expect(await screen.findByText(/Correo cambiado/)).toBeTruthy();
    expect(screen.getByText('new@example.test')).toBeTruthy();
    expect(api.of('POST /api/v1/me/email')[0]!.body).toEqual({ newEmail: 'new@example.test' });
  });

  it('should sign out and forget the report it had seen', async () => {
    writeStored('my-report', '{"id":"r1"}');
    fakeApi(routes({ 'POST /api/v1/auth/logout': { status: 204 } }));
    renderWithTexts(<AccountScreen />);

    await press('Cerrar sesión');

    expect(await screen.findByLabelText('Tu correo')).toBeTruthy();
    expect(readStored('session')).toBeNull();
    expect(readStored('my-report')).toBeNull();
  });

  it('should say what goes, ask who it is and only then delete', async () => {
    const api = fakeApi(
      routes({
        'GET /api/v1/me/deletion-preview': {
          data: {
            reports: 1,
            sightings: 2,
            animals: 1,
            zones: 0,
            sheltersLosingLastMember: [],
          },
        },
        'DELETE /api/v1/me': { status: 204 },
      }),
    );
    renderWithTexts(<AccountScreen />);

    await press('Borrar mi cuenta');
    expect(
      await screen.findByText('Tu anuncio deja de verse. Si sigue abierto, se cierra.'),
    ).toBeTruthy();
    expect(screen.getByText(/Tus 2 avisos se quedan/)).toBeTruthy();
    expect(api.of('DELETE /api/v1/me')).toHaveLength(0);
    await press('Seguir');
    await press('Mandadme el código');
    await typeCode();
    await press('Sí, borrar mi cuenta');

    expect(await screen.findByText(/Ya no tenemos tus datos/)).toBeTruthy();
    expect(api.of('DELETE /api/v1/me')[0]!.body).toEqual({ confirmFreeze: false });
    expect(readStored('session')).toBeNull();
  });
});

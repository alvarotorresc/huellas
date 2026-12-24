import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readStored } from '../../api/storage';
import { fakeApi } from '../../testing/fake-api';
import { me } from '../../testing/fixtures';
import { renderWithTexts } from '../../testing/render';
import { keepPending, loadPending } from './pending';
import { googleAddress, SignIn } from './SignIn';

const captcha = vi.hoisted(() => ({ take: vi.fn() }));
vi.mock('../../api/captcha', () => ({
  captchaSource: () => captcha,
  solveCaptcha: () => Promise.resolve({ payload: 'solved', expiresAt: Date.now() + 60_000 }),
}));

const CODE = 'POST /api/v1/auth/code';
const VERIFY = 'POST /api/v1/auth/code/verify';
const signIn = { data: { me, isNewAccount: true } };

beforeEach(() => captcha.take.mockResolvedValue('solved'));
afterEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

const type = (label: string, text: string) => userEvent.type(screen.getByLabelText(label), text);
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));

describe('signing in', () => {
  it('should offer to leave the address when no new account can be made', async () => {
    const WAIT = 'POST /api/v1/signup-waitlist';
    const api = fakeApi({
      [CODE]: { status: 202, data: { requestId: '01890000-0000-7000-8000-0000000000d1' } },
      [VERIFY]: { error: 'SIGNUPS_PAUSED', status: 403 },
      [WAIT]: { status: 202, data: {} },
    });
    renderWithTexts(<SignIn returnTo="/es/lost" />);

    await type('Tu correo', 'nueva@example.test');
    await press('Mandadme un código');
    await screen.findByLabelText('Código de 6 cifras');
    await type('Código de 6 cifras', '123456');

    expect(
      await screen.findByRole('heading', { name: 'Ahora no se pueden crear cuentas nuevas' }),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Avisar de un animal sin cuenta' })).toBeTruthy();
    await press('Avisadme cuando abran');
    expect(await screen.findByText(/Apuntado/)).toBeTruthy();
    expect(api.of(WAIT)[0]!.body).toEqual({ email: 'nueva@example.test', captcha: 'solved' });
  });

  it('should send a code and enter with its sixth digit', async () => {
    const api = fakeApi({
      [CODE]: { status: 202, data: { requestId: '01890000-0000-7000-8000-0000000000d1' } },
      [VERIFY]: signIn,
    });
    const done = vi.fn();
    renderWithTexts(<SignIn returnTo="/es/lost" onSignedIn={done} />);

    await type('Tu correo', ' Marta@Example.test');
    await press('Mandadme un código');
    await screen.findByText(/código a Marta@Example.test/);
    await type('Código de 6 cifras', '123 456');

    await waitFor(() => expect(done).toHaveBeenCalled());
    expect(api.of(VERIFY)[0]!.body).toMatchObject({
      email: 'Marta@Example.test',
      code: '123456',
      requestId: '01890000-0000-7000-8000-0000000000d1',
      platform: 'WEB',
    });
    expect(loadPending()).toBeNull();
    expect(readStored('session')).toContain('marta@example.test');
  });

  it('should come back to the code after going to the mail application', () => {
    keepPending({
      email: 'a@b.es',
      requestId: '01890000-0000-7000-8000-0000000000d1',
      sentAt: Date.now(),
      returnTo: '/es',
    });
    renderWithTexts(<SignIn returnTo="/es" />);

    expect(screen.getByLabelText('Código de 6 cifras')).toBeTruthy();
    expect(screen.queryByText(/ya han pasado/)).toBeNull();
  });

  it('should say that an old code has run out and send another', async () => {
    keepPending({
      email: 'a@b.es',
      requestId: '01890000-0000-7000-8000-0000000000d1',
      sentAt: Date.now() - 11 * 60_000,
      returnTo: '/es',
    });
    const api = fakeApi({
      [CODE]: { status: 202, data: { requestId: '01890000-0000-7000-8000-0000000000d2' } },
    });
    renderWithTexts(<SignIn returnTo="/es" />);

    expect(screen.getByText(/ya han pasado/)).toBeTruthy();
    await press('Mandar otra vez');

    await waitFor(() =>
      expect(loadPending()?.requestId).toBe('01890000-0000-7000-8000-0000000000d2'),
    );
    expect(screen.queryByText(/ya han pasado/)).toBeNull();
    expect(api.of(CODE)).toHaveLength(1);
  });

  it('should keep the person on the code when it is wrong', async () => {
    keepPending({
      email: 'a@b.es',
      requestId: '01890000-0000-7000-8000-0000000000d1',
      sentAt: Date.now(),
      returnTo: '/es',
    });
    fakeApi({ [VERIFY]: { error: 'INVALID_CODE', status: 400 } });
    renderWithTexts(<SignIn returnTo="/es" />);

    await type('Código de 6 cifras', '000000');

    expect(await screen.findByText(/no es correcto o ha caducado/)).toBeTruthy();
  });

  it('should solve a captcha when asked and send again', async () => {
    const api = fakeApi({
      'POST /api/v1/auth/link': [
        { error: 'CAPTCHA_REQUIRED', status: 400 },
        { status: 202, data: {} },
      ],
    });
    renderWithTexts(<SignIn returnTo="/es" />);

    await type('Tu correo', 'a@b.es');
    await press('Prefiero un enlace');

    await screen.findByText('Te hemos mandado un enlace a a@b.es.');
    expect(api.calls.at(-1)!.body).toEqual({ email: 'a@b.es', captcha: 'solved' });
    await press('Usar otro correo');
    expect(screen.getByLabelText('Tu correo')).toBeTruthy();
  });

  it('should not send an address that is not one', async () => {
    const api = fakeApi({});
    renderWithTexts(<SignIn returnTo="/es" />);

    await type('Tu correo', 'marta');
    await press('Mandadme un código');

    expect(screen.getByText('Revisa el correo.')).toBeTruthy();
    expect(api.calls).toHaveLength(0);
  });

  it('should say when there is no connection and keep what was typed', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fakeApi({ [CODE]: 'network' });
    renderWithTexts(<SignIn returnTo="/es" />);

    await type('Tu correo', 'a@b.es');
    await press('Mandadme un código');
    await act(() => vi.advanceTimersByTimeAsync(5000));

    expect(await screen.findByText(/No hemos podido conectar/)).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Tu correo').value).toBe('a@b.es');
  });

  it('should ask Google to bring the person back', () => {
    expect(googleAddress('/es/lost?animal=1')).toContain(
      'returnTo=%2Fes%2Flost%3Fanimal%3D1%26google%3D1',
    );
  });
});

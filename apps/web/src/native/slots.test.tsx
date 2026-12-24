import { me } from '../testing/fixtures';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeApi } from '../testing/fake-api';
import { renderWithTexts } from '../testing/render';
import GoogleButton from './GoogleButton';
import { LandingByQuery } from './LandingByQuery';
import PosterShare from './PosterShare';
import { PlatformShell } from './slots';

const phone = vi.hoisted(() => ({
  inApp: true,
  signIn: vi.fn(),
  capture: vi.fn(() => Promise.resolve({ uri: 'file:///poster.png' })),
  share: vi.fn(() => Promise.resolve({})),
}));

vi.mock('next/navigation', async () => ({
  ...(await import('../testing/navigation')),
  useParams: () => ({}),
  useSearchParams: () => new URLSearchParams('id=abc'),
}));
vi.mock('@capacitor/share', () => ({ Share: { share: phone.share } }));
vi.mock('./plugins', () => ({
  inApp: () => phone.inApp,
  Shell: { capture: phone.capture },
  GoogleSignIn: { signIn: phone.signIn },
}));

beforeEach(() => {
  phone.inApp = true;
  vi.clearAllMocks();
  localStorage.clear();
});

describe('the slots of the web', () => {
  it('should add nothing to the served web', () => {
    renderWithTexts(
      <PlatformShell>
        <p>la página</p>
      </PlatformShell>,
    );

    expect(screen.getByText('la página')).toBeDefined();
  });

  it('should show no button of the app in a browser', () => {
    phone.inApp = false;
    renderWithTexts(
      <>
        <PosterShare />
        <GoogleButton />
      </>,
    );

    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('sharing the poster', () => {
  it('should send the sheet as a picture, and say when it cannot', async () => {
    const sheet = document.createElement('article');
    sheet.dataset.poster = '';
    sheet.scrollIntoView = () => undefined;
    sheet.getBoundingClientRect = () => ({ x: 0, y: 0, width: 10, height: 10 }) as DOMRect;
    document.body.append(sheet);
    renderWithTexts(<PosterShare />);
    const button = screen.getByRole('button', { name: 'Compartir el cartel' });

    await userEvent.click(button);
    await waitFor(() =>
      expect(phone.share).toHaveBeenCalledWith({ files: ['file:///poster.png'] }),
    );

    phone.capture.mockRejectedValueOnce(new Error('capture'));
    await userEvent.click(button);
    expect(await screen.findByText(/No hemos podido preparar la imagen/)).toBeDefined();
    sheet.remove();
  });
});

describe('entering with Google in the app', () => {
  const routes = {
    'POST /api/v1/auth/google/nonce': { data: { nonce: 'once' } },
    'POST /api/v1/auth/google/token': {
      data: { me: { ...me, email: 'marta@example.com' }, token: 't', isNewAccount: false },
    },
  };

  it('should carry the number of the API to Google and its token back', async () => {
    const api = fakeApi(routes);
    phone.signIn.mockResolvedValue({ idToken: 'google-token' });
    const entered = vi.fn();
    renderWithTexts(<GoogleButton onSignedIn={entered} />);

    await userEvent.click(screen.getByRole('button', { name: 'Entrar con Google' }));

    await waitFor(() => expect(entered).toHaveBeenCalled());
    expect(phone.signIn).toHaveBeenCalledWith(expect.objectContaining({ nonce: 'once' }));
    expect(api.calls.length).toBe(2);
  });

  it('should do nothing when the sheet is closed, and say when it fails', async () => {
    fakeApi(routes);
    phone.signIn.mockResolvedValueOnce({ idToken: null }).mockRejectedValueOnce(new Error('no'));
    const entered = vi.fn();
    renderWithTexts(<GoogleButton onSignedIn={entered} />);
    const button = screen.getByRole('button', { name: 'Entrar con Google' });

    await userEvent.click(button);
    await userEvent.click(button);

    expect(await screen.findByText(/No hemos podido entrar con Google/)).toBeDefined();
    expect(entered).not.toHaveBeenCalled();
  });
});

describe('a notification inside the app', () => {
  it('should ask for the one the address names', async () => {
    const api = fakeApi({
      'GET /api/v1/notifications/abc': { status: 404, error: 'NOT_FOUND' },
    });

    renderWithTexts(<LandingByQuery />);

    await waitFor(() => expect(api.calls.length).toBeGreaterThan(0));
  });
});

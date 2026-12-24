import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useFeedback } from '../platform/FeedbackContext';
import { useDeviceNotifications } from '../platform/NotificationsContext';
import { router } from '../testing/navigation';
import NativeShell from './NativeShell';

const phone = vi.hoisted(() => {
  const listeners: Record<string, (event: never) => void> = {};
  return {
    listeners,
    removed: vi.fn(),
    minimizeApp: vi.fn(),
    vibrate: vi.fn(() => Promise.resolve()),
    paint: vi.fn(() => Promise.resolve()),
    read: vi.fn(() => Promise.resolve({ value: 'kept-token' })),
    openTab: vi.fn(() => Promise.resolve()),
  };
});

vi.mock('next/navigation', async () => import('../testing/navigation'));
vi.mock('@capacitor/browser', () => ({ Browser: { open: phone.openTab } }));
vi.mock('@capacitor/app', () => ({
  App: {
    addListener: (name: string, listener: (event: never) => void) => {
      phone.listeners[name] = listener;
      return Promise.resolve({ remove: phone.removed });
    },
    minimizeApp: phone.minimizeApp,
  },
}));
vi.mock('./plugins', () => ({
  inApp: () => true,
  Shell: { vibrate: phone.vibrate, paint: phone.paint, print: () => Promise.resolve() },
  Vault: { get: phone.read, set: () => Promise.resolve(), remove: () => Promise.resolve() },
  Push: {},
}));

const emit = (name: string, event: object = {}) => {
  act(() => {
    phone.listeners[name]!(event as never);
  });
};

function Probe() {
  const { vibrate } = useFeedback();
  const { settings } = useDeviceNotifications();
  return (
    <button type="button" onClick={() => vibrate('tap')}>
      {settings?.label}
    </button>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, '', '/es/explore');
  // jsdom lays nothing out, so there is nothing under a point.
  document.elementFromPoint = () => null;
});

describe('the shell of the app', () => {
  it('should hand the pages the vibration and the notifications of the phone', async () => {
    render(
      <NativeShell>
        <Probe />
      </NativeShell>,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Abrir los ajustes' }));

    expect(phone.vibrate).toHaveBeenCalled();
  });

  it('should read the session from the phone before anything asks for it', async () => {
    const { credentialHeaders, credentialsReady } = await import('../api/credentials');

    await credentialsReady();

    expect(credentialHeaders()).toContainEqual(['Authorization', 'Bearer kept-token']);
  });

  it('should say how much the phone enlarges the text, for what must not grow with it', () => {
    const real = window.getComputedStyle.bind(window);
    // As a WebView answers with the text of the phone at 200 %.
    const styles = vi
      .spyOn(window, 'getComputedStyle')
      .mockImplementation((element) =>
        (element as HTMLElement).style.fontSize === '100px'
          ? ({ fontSize: '200px' } as CSSStyleDeclaration)
          : real(element),
      );

    render(<NativeShell>nada</NativeShell>);

    expect(document.documentElement.style.getPropertyValue('--text-zoom')).toBe('2');
    styles.mockRestore();
  });

  it('should open the screen of a tapped link', () => {
    render(<NativeShell>nada</NativeShell>);

    emit('appUrlOpen', { url: 'https://example.org/n/abc' });
    emit('appUrlOpen', { url: 'https://elsewhere.test/n/abc' });

    expect(router.push).toHaveBeenCalledExactlyOnceWith('/n?id=abc');
  });

  it('should load anew the screen that reads its token from the address', () => {
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    render(<NativeShell>nada</NativeShell>);

    emit('appUrlOpen', { url: 'https://example.org/e#s.token' });

    expect(assign).toHaveBeenCalledWith('/e#s.token');
  });

  it('should open what asks for a new tab over the app, and leave the rest alone', async () => {
    render(
      <NativeShell>
        <a href="/es/report?code=L-7K2QX" target="_blank">
          el anuncio
        </a>
        <a href="https://wa.me/34" target="_blank">
          fuera
        </a>
      </NativeShell>,
    );

    await userEvent.click(screen.getByText('el anuncio'));
    await userEvent.click(screen.getByText('fuera'));

    expect(phone.openTab).toHaveBeenCalledExactlyOnceWith({
      url: 'http://localhost:3100/L-7K2QX',
    });
  });

  it('should go home after entering by a link, and leave from home', async () => {
    const { unmount } = render(<NativeShell>nada</NativeShell>);

    emit('backButton', { canGoBack: false });
    expect(router.replace).toHaveBeenCalledWith('/es');

    window.history.replaceState(null, '', '/es');
    emit('backButton', { canGoBack: true });
    expect(phone.minimizeApp).toHaveBeenCalled();

    const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined);
    window.history.replaceState(null, '', '/es/zones');
    emit('backButton', { canGoBack: true });
    expect(back).toHaveBeenCalled();

    unmount();
    await vi.waitFor(() => expect(phone.removed).toHaveBeenCalledTimes(2));
  });
});

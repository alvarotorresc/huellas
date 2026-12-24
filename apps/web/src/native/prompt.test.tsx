// What the notification prompt of the web says and offers inside the app.
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PushPrompt } from '../features/notifications/PushPrompt';
import { signedIn } from '../features/account/useSession';
import { NotificationsProvider } from '../platform/NotificationsContext';
import { fakeApi } from '../testing/fake-api';
import { me } from '../testing/fixtures';
import { renderWithTexts } from '../testing/render';
import { nativeNotifications } from './notifications';

vi.mock('next/navigation', async () => import('../testing/navigation'));

afterEach(() => localStorage.clear());

function phone(state: 'denied' | 'unsupported' | 'on') {
  return {
    status: vi.fn(() => Promise.resolve({ state })),
    subscribe: () => Promise.resolve({ token: null }),
    current: () => Promise.resolve({ token: null }),
    unsubscribe: () => Promise.resolve(),
    openSettings: vi.fn(() => Promise.resolve()),
  };
}

function show(push: ReturnType<typeof phone>) {
  // Or whatever answers on this machine would end the session.
  fakeApi({ 'GET /api/v1/me': { data: me } });
  signedIn({ email: 'marta@example.com' });
  renderWithTexts(
    <NotificationsProvider value={nativeNotifications(push)}>
      <PushPrompt reason="zones" />
    </NotificationsProvider>,
  );
}

describe('asking for notifications in the app', () => {
  it('should send to the settings of the phone after a refusal, and read them again', async () => {
    const push = phone('denied');
    show(push);

    await userEvent.click(await screen.findByRole('button', { name: 'Abrir los ajustes' }));

    expect(push.openSettings).toHaveBeenCalled();
    const read = push.status.mock.calls.length;
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(push.status.mock.calls.length).toBeGreaterThan(read));
  });

  it('should not talk about a browser in a build without push', async () => {
    show(phone('unsupported'));

    expect(await screen.findByText(/todavía no puede recibir notificaciones/)).toBeDefined();
    expect(screen.queryByText(/navegador/i)).toBeNull();
  });
});

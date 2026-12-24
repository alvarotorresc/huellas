import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeviceNotifications, NotificationState } from '../../platform/notifications';
import { NotificationsProvider } from '../../platform/NotificationsContext';
import { fakeApi } from '../../testing/fake-api';
import { me } from '../../testing/fixtures';
import { renderWithTexts } from '../../testing/render';
import { forgetCheck, signedIn } from '../account/useSession';
import { KeepSubscription } from './KeepSubscription';
import { PushPrompt } from './PushPrompt';
import type { PushReason } from './PushPrompt';

const SAVE = 'PUT /api/v1/me/push-subscription';
const REMOVE = 'DELETE /api/v1/me/push-subscription';
const subscription = {
  channel: 'WEB_PUSH' as const,
  credential: { endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: 'p', auth: 'a' } },
};

function device(state: NotificationState, extra: Partial<DeviceNotifications> = {}) {
  return {
    state: vi.fn(() => Promise.resolve(state)),
    subscribe: vi.fn(() => Promise.resolve(subscription)),
    current: vi.fn(() => Promise.resolve(subscription)),
    unsubscribe: vi.fn(() => Promise.resolve()),
    ...extra,
  } satisfies DeviceNotifications;
}

const show = (with_: DeviceNotifications, reason: PushReason = 'zones') =>
  renderWithTexts(
    <NotificationsProvider value={with_}>
      <PushPrompt reason={reason} />
    </NotificationsProvider>,
  );
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const routes = () =>
  fakeApi({
    'GET /api/v1/me': { data: me },
    [SAVE]: { status: 204 },
    [REMOVE]: { status: 204 },
  });

beforeEach(() => {
  signedIn(me);
  forgetCheck();
});
afterEach(() => localStorage.clear());

describe('asking for notifications', () => {
  it('should ask only after a tap, and tell the API where to push', async () => {
    const api = routes();
    const phone = device('ask');
    show(phone);

    expect(
      await screen.findByText('Las alertas de tus zonas llegan como notificación.'),
    ).toBeTruthy();
    expect(phone.subscribe).not.toHaveBeenCalled();
    await press('Avisadme aquí');

    await waitFor(() => expect(api.of(SAVE)).toHaveLength(1));
    expect(api.of(SAVE)[0]!.body).toEqual(subscription);
  });

  it('should explain how to undo a refusal and what still arrives', async () => {
    routes();
    const phone = device('ask', {
      state: vi
        .fn<DeviceNotifications['state']>()
        .mockResolvedValueOnce('ask')
        .mockResolvedValue('denied'),
      subscribe: vi.fn(() => Promise.resolve(null)),
    });
    show(phone, 'report');

    await userEvent.click(await screen.findByRole('button', { name: 'Avisadme aquí' }));

    expect(await screen.findByText(/Las tienes bloqueadas/)).toBeTruthy();
    expect(
      screen.getByText('Lo importante sobre tu animal te llega igual por correo.'),
    ).toBeTruthy();
  });

  it('should show an iPhone how to put the web on its home screen', async () => {
    routes();
    show(device('install'));

    expect(await screen.findByText('Elige «Añadir a pantalla de inicio».')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('should say when it could not be turned on', async () => {
    routes();
    show(device('ask', { subscribe: vi.fn(() => Promise.reject(new Error('push service'))) }));

    await userEvent.click(await screen.findByRole('button', { name: 'Avisadme aquí' }));

    expect(await screen.findByText(/No hemos podido activarlas/)).toBeTruthy();
  });

  it('should turn them off from the account', async () => {
    const api = routes();
    const phone = device('on', {
      state: vi
        .fn<DeviceNotifications['state']>()
        .mockResolvedValueOnce('on')
        .mockResolvedValue('ask'),
    });
    show(phone, 'account');

    await userEvent.click(
      await screen.findByRole('button', { name: 'Desactivarlas en este dispositivo' }),
    );

    await waitFor(() => expect(phone.unsubscribe).toHaveBeenCalled());
    expect(api.of(REMOVE)).toHaveLength(1);
  });

  it('should hand an existing subscription to whoever is signed in', async () => {
    const api = routes();
    const phone = device('on');
    renderWithTexts(
      <NotificationsProvider value={phone}>
        <KeepSubscription />
      </NotificationsProvider>,
    );

    await waitFor(() => expect(api.of(SAVE)).toHaveLength(1));
  });
});

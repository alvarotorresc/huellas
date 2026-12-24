import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeApi } from '../../testing/fake-api';
import { matchId, reportId } from '../../testing/fixtures';
import { router } from '../../testing/navigation';
import { renderWithTexts } from '../../testing/render';
import { holdFragment, readFragment } from '../manage/held-link';
import { NotificationLanding } from './NotificationLanding';

vi.mock('next/navigation', async () => ({
  ...(await import('../../testing/navigation')),
  useParams: () => ({ id: 'n1' }),
}));

const GET = 'GET /api/v1/notifications/n1';
const OPENED = 'POST /api/v1/notifications/n1/opened';

afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.clearAllMocks();
});

describe('the link of an email', () => {
  it('should open the sighting it was about and count the tap', async () => {
    const api = fakeApi({
      [GET]: {
        data: {
          key: 'SIGHTING_LINKED',
          destination: 'MATCHED_SIGHTING',
          state: 'CURRENT',
          reportId,
          matchId,
        },
      },
      [OPENED]: { status: 204 },
    });
    renderWithTexts(<NotificationLanding />);

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith(`/es/mine?report=${reportId}&match=${matchId}`),
    );
    expect(api.of(OPENED)).toHaveLength(1);
  });

  it.each([
    [{ destination: 'OWN_REPORT', reportId }, `/es/mine?report=${reportId}`],
    [{ destination: 'PUBLIC_REPORT', reportCode: 'H-7K2QX' }, '/es/H-7K2QX'],
    [{ destination: 'PUBLIC_SIGHTING', sightingId: reportId }, `/es/explore?sighting=${reportId}`],
    [{ destination: 'OWN_SIGHTING', sightingId: reportId }, `/e?sighting=${reportId}`],
    [{ destination: 'ADMIN_SHELTER' }, '/es/admin'],
    [{ destination: 'ADMIN_COMPLAINT' }, '/es/admin'],
    [{ destination: 'SESSION' }, '/es/account'],
    [
      { destination: 'ZONE_DIGEST', since: '2026-12-22T10:00:00.000Z' },
      '/es/zones?since=2026-12-22T10%3A00%3A00.000Z',
    ],
    [{ destination: 'SHELTER_TRANSFER' }, '/es/panel?tab=transfers'],
    [{ destination: 'SHELTER_MATCHES' }, '/es/panel?tab=owners'],
    [{ destination: 'ADOPTION_ANIMAL' }, '/es/panel?tab=adoptions'],
    [{ destination: 'VERIFICATION' }, '/es/panel?tab=intakes'],
    [{ destination: 'ANIMAL_TRANSFER' }, '/es/animals'],
    [
      { destination: 'REMOVED_CONTENT', entity: { type: 'ANIMAL', id: reportId } },
      '/es/panel?tab=adoptions',
    ],
  ])('should lead to %o', async (answer, to) => {
    fakeApi({
      [GET]: { data: { key: 'REPORT_REMINDER', state: 'CURRENT', ...answer } },
      [OPENED]: { status: 204 },
    });
    renderWithTexts(<NotificationLanding />);

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(to));
  });

  it('should open the question about a contact with the token the push did not carry', async () => {
    fakeApi({
      [GET]: {
        data: {
          key: 'CONTACT_PERMISSION_REQUESTED',
          destination: 'OWN_SIGHTING',
          state: 'CURRENT',
          sightingId: reportId,
          contactToken: 'c.match.mac',
        },
      },
      [OPENED]: { status: 204 },
    });
    renderWithTexts(<NotificationLanding />);

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/e'));
    expect(readFragment()).toBe('c.match.mac');
  });

  it('should not let an earlier link take the place of the screen it opens', async () => {
    holdFragment('c.earlier.mac');
    fakeApi({
      [GET]: {
        data: {
          key: 'CUSTODY_CHECK',
          destination: 'OWN_SIGHTING',
          state: 'CURRENT',
          sightingId: reportId,
        },
      },
      [OPENED]: { status: 204 },
    });
    renderWithTexts(<NotificationLanding />);

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(`/e?sighting=${reportId}`));
    expect(readFragment()).toBe('');
  });

  it.each(['LOST_REPORT', 'SIGHTING'])('should explain a removed %s right here', async (type) => {
    fakeApi({
      [GET]: {
        data: {
          key: 'CONTENT_REMOVED',
          destination: 'REMOVED_CONTENT',
          state: 'CURRENT',
          entity: { type, id: reportId },
        },
      },
    });
    renderWithTexts(<NotificationLanding />);

    expect(await screen.findByText(/Lo hemos retirado tras revisar una denuncia/)).toBeTruthy();
    expect(document.querySelector('[data-pack]')).toBeNull();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('should ask to sign in when it is for an account', async () => {
    fakeApi({ [GET]: { error: 'UNAUTHORIZED', status: 401 } });
    renderWithTexts(<NotificationLanding />);

    expect(await screen.findByLabelText('Tu correo')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Entra para verlo' })).toBeTruthy();
    expect(screen.getByText('Usa el correo de tu cuenta.')).toBeTruthy();
  });

  it('should send an invitation with no account to the panel', async () => {
    fakeApi({ [GET]: { error: 'NOT_FOUND', status: 404 } });
    renderWithTexts(<NotificationLanding />);

    const panel = await screen.findByRole('link', { name: 'Ir al panel de protectora' });
    expect(panel.getAttribute('href')).toBe('/es/panel');
    expect(screen.getByRole('heading', { name: 'Esto ya no está disponible' })).toBeTruthy();
  });

  it.each([
    ['NOT_FOUND', 404],
    ['UNAVAILABLE', 200],
  ])('should say when there is nothing to open: %s', async (code, status) => {
    fakeApi({
      [GET]:
        status === 404
          ? { error: code, status }
          : {
              data: {
                key: 'STRONG_MATCH',
                destination: 'MATCHED_SIGHTING',
                state: 'UNAVAILABLE',
              },
            },
    });
    renderWithTexts(<NotificationLanding />);

    expect(await screen.findByRole('heading', { name: 'Esto ya no está disponible' })).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
  });
});

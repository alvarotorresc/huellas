import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeApi } from '../../testing/fake-api';
import { me } from '../../testing/fixtures';
import { POINTED } from '../../testing/fake-map';
import { router, setQuery } from '../../testing/navigation';
import { renderWithTexts } from '../../testing/render';
import { forgetCheck, signedIn } from '../account/useSession';
import { clock, minuteOf } from './QuietHoursBlock';
import { zoneNameOk } from './ZoneEditor';
import { ZonesScreen } from './ZonesScreen';

vi.mock('../../ui/map/MapView', () => import('../../testing/fake-map'));
vi.mock('next/navigation', () => import('../../testing/navigation'));

const ZONES = 'GET /api/v1/alert-zones';
const CREATE = 'POST /api/v1/alert-zones';
const ME = 'GET /api/v1/me';
const DIGEST = 'GET /api/v1/alerts/digest';

const zone = {
  id: '01890000-0000-7000-8000-000000000071',
  name: 'Casa',
  location: { lat: 37.384, lng: -6.004 },
  radiusMeters: 2000,
  notifyReports: true,
  notifySightings: true,
  status: 'ACTIVE' as const,
};
const account = { ...me, quietHours: null };

const routes = (extra: Parameters<typeof fakeApi>[0] = {}) => ({
  [ME]: { data: account },
  [ZONES]: { data: [zone] },
  [DIGEST]: { data: [] },
  ...extra,
});

const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const heading = (name: string | RegExp) => screen.findByRole('heading', { name });

beforeEach(() => {
  signedIn(me);
  forgetCheck();
  setQuery('');
});
afterEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

describe('the zones somebody wants to hear about', () => {
  it('should ask to sign in, saying that nobody else sees them', () => {
    localStorage.clear();
    renderWithTexts(<ZonesScreen />);

    expect(screen.getByText(/Tus zonas solo las ves tú/)).toBeTruthy();
    expect(screen.getByLabelText('Tu correo')).toBeTruthy();
  });

  it('should open the form of the first one straight away, with sensible answers', async () => {
    const api = fakeApi(routes({ [ZONES]: { data: [] }, [CREATE]: { data: zone } }));
    renderWithTexts(<ZonesScreen />);
    expect(await heading('Nueva zona')).toBeTruthy();

    await press('point at the map');
    await press('Avisadme de esta zona');

    await waitFor(() => expect(api.of(CREATE)).toHaveLength(1));
    expect(api.of(CREATE)[0]!.body).toEqual({
      name: 'Casa',
      location: POINTED,
      radiusMeters: 2000,
      notifyReports: true,
      notifySightings: true,
    });
    expect(api.of(CREATE)[0]!.headers.get('Idempotency-Key')).toBeTruthy();
    expect(router.replace).toHaveBeenCalledWith('/es/zones');
  });

  it('should not create a zone that has no place, nor one that warns of nothing', async () => {
    const api = fakeApi(routes({ [ZONES]: { data: [] } }));
    renderWithTexts(<ZonesScreen />);
    await heading('Nueva zona');

    await userEvent.click(screen.getByRole('switch', { name: /Animales perdidos/ }));
    await userEvent.click(screen.getByRole('switch', { name: /Animales vistos/ }));
    await press('Avisadme de esta zona');

    expect(screen.getByText(/Falta colocar la zona/)).toBeTruthy();
    expect(screen.getByText('Elige al menos una de las dos.')).toBeTruthy();
    expect(api.of(CREATE)).toHaveLength(0);
  });

  it('should list each zone with its size and what it warns of', async () => {
    fakeApi(routes({ [ZONES]: { data: [{ ...zone, status: 'MUTED', notifyReports: false }] } }));
    renderWithTexts(<ZonesScreen />);

    const link = await screen.findByRole('link', { name: /Casa/ });
    expect(link.textContent).toContain('2 km. Solo vistos y encontrados.');
    expect(link.textContent).toContain('Silenciada');
    expect(screen.getByRole('link', { name: 'Añadir otra zona' })).toBeTruthy();
  });

  it('should say when there is no room for another zone', async () => {
    const zones = [zone, { ...zone, id: `${zone.id.slice(0, -1)}2` }, { ...zone, id: 'b' }];
    fakeApi(
      routes({
        [ZONES]: {
          data: zones.map((each, at) => ({ ...each, id: `${zone.id.slice(0, -1)}${at}` })),
        },
      }),
    );
    renderWithTexts(<ZonesScreen />);

    expect(await screen.findByText('Tienes las 3 zonas que se pueden tener.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Añadir otra zona' })).toBeNull();
  });

  it('should mute and delete a zone, the second only after a second press', async () => {
    const UPDATE = `PATCH /api/v1/alert-zones/${zone.id}`;
    const DELETE = `DELETE /api/v1/alert-zones/${zone.id}`;
    const api = fakeApi(
      routes({ [UPDATE]: { data: { ...zone, status: 'MUTED' } }, [DELETE]: { status: 204 } }),
    );
    setQuery(`zone=${zone.id}`);
    renderWithTexts(<ZonesScreen />);
    await heading('Tu zona: Casa');

    await userEvent.click(screen.getByRole('switch', { name: /Avisarme de esta zona/ }));
    await press('Guardar los cambios');
    await waitFor(() => expect(api.of(UPDATE)).toHaveLength(1));
    expect(api.of(UPDATE)[0]!.body).toMatchObject({ status: 'MUTED', name: 'Casa' });

    await press('Borrar la zona');
    expect(api.of(DELETE)).toHaveLength(0);
    await press('Sí, borrar Casa');
    await waitFor(() => expect(api.of(DELETE)).toHaveLength(1));
  });

  it('should set the silence of the night and put it back if it is refused', async () => {
    const PATCH = 'PATCH /api/v1/me';
    const api = fakeApi(
      routes({
        [PATCH]: [
          { data: { ...account, quietHours: { startMinute: 1380, endMinute: 480 } } },
          { error: 'INTERNAL_ERROR', status: 500 },
        ],
      }),
    );
    renderWithTexts(<ZonesScreen />);

    const silence = await screen.findByRole('switch', { name: /Silencio de noche/ });
    await userEvent.click(silence);
    await waitFor(() => expect(api.of(PATCH)).toHaveLength(1));
    expect(api.of(PATCH)[0]!.body).toEqual({ quietHours: { startMinute: 1380, endMinute: 480 } });
    expect(screen.getByText('De 23:00 a 08:00 no te despertamos.')).toBeTruthy();
    expect(screen.getByText('Lo que pase con tu propio animal llega siempre.')).toBeTruthy();

    await userEvent.click(silence);
    await waitFor(() => expect(silence.getAttribute('aria-checked')).toBe('true'));
  });

  it('should show what a grouped notification spoke of, from that moment', async () => {
    const since = '2026-12-22T10:00:00.000Z';
    const api = fakeApi(
      routes({
        [DIGEST]: {
          data: [
            {
              type: 'REPORT',
              code: 'H-7K2QX',
              name: 'Toby',
              species: 'DOG',
              areaLabel: 'Triana',
              state: 'FOUND',
              zoneName: 'Casa',
              at: since,
            },
            {
              type: 'SIGHTING',
              sightingId: '01890000-0000-7000-8000-000000000043',
              inCustody: true,
              species: 'CAT',
              areaLabel: null,
              state: 'CURRENT',
              zoneName: null,
              at: since,
            },
          ],
        },
      }),
    );
    setQuery(`since=${since}`);
    renderWithTexts(<ZonesScreen />);

    expect(await screen.findByRole('link', { name: /Toby se ha perdido/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Gato encontrado/ }).getAttribute('href')).toBe(
      '/es/explore?sighting=01890000-0000-7000-8000-000000000043',
    );
    expect(screen.getByText('Ya está en casa')).toBeTruthy();
    expect(api.of(DIGEST)[0]!.query.get('since')).toBe(since);
  });
});

describe('the small rules of a zone', () => {
  it('should refuse names with figures or contacts, which travel in notifications', () => {
    expect(zoneNameOk('Casa de mis padres')).toBe(true);
    expect(zoneNameOk('Calle Betis 12')).toBe(false);
    expect(zoneNameOk('  ')).toBe(false);
    expect(zoneNameOk('a@b.es')).toBe(false);
  });

  it('should read and write the minute of the day', () => {
    expect(clock(1380)).toBe('23:00');
    expect(minuteOf('08:30')).toBe(510);
    expect(minuteOf('')).toBeUndefined();
  });
});

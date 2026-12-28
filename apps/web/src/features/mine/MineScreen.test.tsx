import { WARNING_TEXTS } from '@levy/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withPictures } from '../../testing/browser';
import { fakeApi } from '../../testing/fake-api';
import {
  matchId,
  me,
  ownerMatch,
  ownerReport,
  publicSighting,
  reportId,
} from '../../testing/fixtures';
import { router, setQuery } from '../../testing/navigation';
import { fakeFeedback, packIsAway, renderWithTexts } from '../../testing/render';
import { forgetCheck, signedIn } from '../account/useSession';
import { MineScreen } from './MineScreen';

vi.mock('../../ui/map/MapView', () => import('../../testing/fake-map'));
vi.mock('next/navigation', () => import('../../testing/navigation'));

const REPORTS = 'GET /api/v1/lost-reports';
const MATCHES = `GET /api/v1/lost-reports/${reportId}/matches`;
const DECIDE = `POST /api/v1/matches/${matchId}/decision`;
const CONTACT = `GET /api/v1/matches/${matchId}/contact`;
const CLOSE = `POST /api/v1/lost-reports/${reportId}/close`;

const held = { ...ownerMatch, sighting: { ...publicSighting, inCustody: true } };
const contact = {
  kind: 'PERSON' as const,
  phone: '+34600000000',
  email: 'lucia@ejemplo.es',
  currentLocation: 'VET' as const,
  scamWarningKey: 'SCAM_WARNING' as const,
};

const routes = (extra: Parameters<typeof fakeApi>[0] = {}) => ({
  'GET /api/v1/me': { data: me },
  [REPORTS]: { data: [ownerReport] },
  [MATCHES]: { data: [held] },
  ...extra,
});

const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const heading = (name: string | RegExp) => screen.findByRole('heading', { name });
const at = (query: string) => setQuery(`report=${reportId}${query}`);
/** The second tap has to come a moment after the first. */
const confirm = async () => {
  await press('Es Toby');
  await new Promise((resolve) => setTimeout(resolve, 450));
  await press(/Sí, es Toby/);
};

beforeEach(() => {
  signedIn(me);
  forgetCheck();
  at('');
  withPictures();
});
afterEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

describe('the report of the missing animal', () => {
  it('should ask to sign in first', () => {
    localStorage.clear();
    renderWithTexts(<MineScreen />);

    expect(screen.getByRole('heading', { level: 1, name: 'Mi anuncio' })).toBeTruthy();
    expect(screen.getByText('Ejemplo, puedes tocarlo')).toBeTruthy();
    expect(screen.getByLabelText('Tu correo')).toBeTruthy();
  });

  it('should offer to publish when there is nothing open', async () => {
    setQuery('');
    fakeApi(routes({ [REPORTS]: { data: [] } }));
    renderWithTexts(<MineScreen />);

    expect(await screen.findByText('No tienes ningún anuncio abierto.')).toBeTruthy();
    expect(await heading('Mi anuncio')).toBeTruthy();
  });

  it('should list the sightings with what is left to look at', async () => {
    fakeApi(routes());
    renderWithTexts(<MineScreen />);

    expect(await screen.findByText('1 aviso, 1 por mirar')).toBeTruthy();
    const card = screen.getByRole('link', { name: /Triana/ });
    expect(card.textContent).toContain('lo tiene alguien');
    expect(card.getAttribute('href')).toContain(`match=${matchId}`);
  });

  it('should put the list and the map side by side on a large screen', async () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    fakeApi(routes());
    renderWithTexts(<MineScreen />);

    expect(await screen.findByRole('link', { name: /Triana/ })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Avisos de Toby en el mapa' })).toBeTruthy();
    expect(screen.queryByRole('radio', { name: 'Mapa' })).toBeNull();
    await press('Pasarlo y el cartel');
    expect(screen.getByRole('link', { name: /WhatsApp/ })).toBeTruthy();
    vi.unstubAllGlobals();
  });

  it('should name a shelter as such, never as somebody', async () => {
    const shelter = { id: '5eed0000-0000-4000-8000-000000000071', name: 'Protectora de muestra' };
    const sheltered = { ...held, sighting: { ...held.sighting, shelter } };
    fakeApi(routes({ [MATCHES]: { data: [sheltered] } }));
    renderWithTexts(<MineScreen />);

    const card = await screen.findByRole('link', { name: /Triana/ });
    expect(card.textContent).toContain('lo tiene una protectora');

    at(`&match=${matchId}`);
    renderWithTexts(<MineScreen />);

    expect(await heading('Protectora de muestra tiene un perro que se parece a Toby')).toBeTruthy();
    expect(screen.queryByText(/Lo tiene alguien/)).toBeNull();
  });

  it('should put them on a map in the order of the clock', async () => {
    at('&view=map');
    fakeApi(routes());
    renderWithTexts(<MineScreen />);

    await userEvent.click(await screen.findByRole('button', { name: 'marker Triana' }));

    expect(router.push).toHaveBeenCalledWith(`/es/mine?report=${reportId}&match=${matchId}`);
  });
});

describe('a sighting', () => {
  beforeEach(() => at(`&match=${matchId}`));

  it('should show on a map where it was seen and where it was lost', async () => {
    fakeApi(routes());
    renderWithTexts(<MineScreen />);

    const map = await screen.findByRole('group', { name: 'Mapa: el aviso y dónde se perdió Toby' });
    expect(within(map).getByRole('button', { name: 'marker Triana' })).toBeTruthy();
    expect(within(map).getByRole('button', { name: 'marker Toby' })).toBeTruthy();
  });

  it('should say how far it was when the town is not known', async () => {
    const nowhere = { ...held, sighting: { ...held.sighting, areaLabel: null, photo: null } };
    fakeApi(routes({ [MATCHES]: { data: [nowhere] } }));
    renderWithTexts(<MineScreen />);

    expect(await screen.findByText(/A menos de 1 km de donde se perdió Toby/)).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'marker Aquí se vio' })).toBeTruthy();
    expect(screen.getByText('El aviso no tiene foto.')).toBeTruthy();
  });

  it('should have no map once the place of the sighting is gone', async () => {
    const erased = { ...held, sighting: { ...held.sighting, location: null } };
    fakeApi(routes({ [MATCHES]: { data: [erased] } }));
    renderWithTexts(<MineScreen />);

    await screen.findByRole('button', { name: 'Es Toby' });
    expect(screen.queryByText('Dónde se vio')).toBeNull();
  });

  it('should say no at once and let it be undone', async () => {
    const api = fakeApi(
      routes({
        [DECIDE]: [{ data: { match: { ...held, status: 'REJECTED' } } }, { data: { match: held } }],
      }),
    );
    renderWithTexts(<MineScreen />);

    await userEvent.click(await screen.findByRole('button', { name: 'No es' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Deshacer' }));

    await screen.findByRole('button', { name: 'Es Toby' });
    expect(api.of(DECIDE).map((call) => call.body)).toEqual([
      { status: 'REJECTED' },
      { status: 'PENDING' },
    ]);
  });

  it('should keep the answer off the screen when it does not get through', async () => {
    fakeApi(routes({ [DECIDE]: { error: 'MATCH_BLOCKED', status: 409 } }));
    renderWithTexts(<MineScreen />);

    await userEvent.click(await screen.findByRole('button', { name: 'No lo sé' }));

    expect(await screen.findByText(/Otra persona ha confirmado/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Es Toby' })).toBeTruthy();
  });

  it('should say that the same sighting can be marked again tomorrow', async () => {
    fakeApi(routes({ [DECIDE]: { error: 'ACCEPT_AGAIN_TOMORROW', status: 429 } }));
    renderWithTexts(<MineScreen />);

    await userEvent.click(await screen.findByRole('button', { name: 'Es Toby' }));
    // The same tap twice is not an answer.
    await new Promise((later) => setTimeout(later, 500));
    await press(/Sí, es /);

    expect(await screen.findByText(/volver a marcarlo como tuyo mañana/)).toBeTruthy();
  });

  it('should show the contact after the second tap, with the warning', async () => {
    fakeApi(
      routes({
        [DECIDE]: {
          data: {
            match: { ...held, status: 'ACCEPTED' },
            contact,
            suggestedFields: ['chipNumber'],
          },
        },
        [`POST /api/v1/matches/${matchId}/apply-fields`]: { data: ownerReport },
      }),
    );
    renderWithTexts(<MineScreen />);
    await screen.findByRole('button', { name: 'Es Toby' });

    await confirm();

    expect(await screen.findByRole('link', { name: 'Llamar' })).toBeTruthy();
    expect(within(screen.getByRole('main')).getByText(WARNING_TEXTS.es.SCAM_WARNING)).toBeTruthy();
    expect(screen.getByText(/Está en un veterinario/)).toBeTruthy();
    // The contact comes first and takes the focus.
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { name: 'Ya puedes contactar' }),
    );
    await press('Añadirlos al anuncio');
    expect(await screen.findByText('Añadido a tu anuncio.')).toBeTruthy();
  });

  it('should read the contact again on coming back to it', async () => {
    fakeApi(
      routes({
        [MATCHES]: { data: [{ ...held, status: 'ACCEPTED' }] },
        [CONTACT]: { data: { ...contact, phone: undefined } },
      }),
    );
    renderWithTexts(<MineScreen />);

    expect(await screen.findByRole('link', { name: 'Escribir un correo' })).toBeTruthy();
  });

  it('should not promise a contact that nobody left', async () => {
    fakeApi(
      routes({
        [MATCHES]: { data: [{ ...held, status: 'ACCEPTED' }] },
        [CONTACT]: { error: 'NOT_FOUND', status: 404 },
      }),
    );
    renderWithTexts(<MineScreen />);

    expect(await screen.findByText(/No dejó forma de contactar/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Has dicho que es Toby' })).toBeTruthy();
    expect(screen.queryByText('Ya puedes contactar')).toBeNull();
  });

  it('should say that permission has been asked and wait', async () => {
    fakeApi(
      routes({
        [DECIDE]: {
          data: { match: { ...held, contactRequest: { state: 'WAITING', expiresAt: null } } },
        },
      }),
    );
    renderWithTexts(<MineScreen />);
    await screen.findByRole('button', { name: 'Es Toby' });

    await confirm();

    expect(await screen.findByText(/Hemos pedido permiso/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Es Toby' })).toBeNull();
    expect(screen.getByRole('button', { name: 'No es' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Llamar' })).toBeNull();
  });

  it('should say when it is no longer in the list', async () => {
    fakeApi(routes({ [MATCHES]: { data: [] } }));
    renderWithTexts(<MineScreen />);

    expect(await screen.findByText('Ese aviso ya no está en tu lista.')).toBeTruthy();
  });
});

describe('closing', () => {
  const closed = (closeReason: 'FOUND' | 'OTHER') => ({
    ...ownerReport,
    status: 'CLOSED' as const,
    closeReason,
    closedAt: '2026-12-23T11:00:00.000Z',
  });

  it('should celebrate coming home, with the match that brought it', async () => {
    at('&close=1');
    const api = fakeApi(
      routes({
        [MATCHES]: { data: [{ ...held, status: 'ACCEPTED' }] },
        [CLOSE]: { data: closed('FOUND') },
      }),
    );
    const feedback = fakeFeedback();
    renderWithTexts(<MineScreen />, feedback);
    await screen.findByRole('button', { name: 'Sí, está en casa' });
    await waitFor(() => expect(api.of(MATCHES)).toHaveLength(1));

    await press('Sí, está en casa');

    expect(await heading('Toby ya está en casa')).toBeTruthy();
    expect(api.of(CLOSE)[0]!.body).toEqual({ reason: 'FOUND', resolvingMatchId: matchId });
    expect(feedback.play).toHaveBeenCalledExactlyOnceWith('home');
    expect(feedback.vibrate).toHaveBeenCalledWith('success');
    expect(screen.getByText(/Volvió el miércoles/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Compartir' })).toBeTruthy();
  });

  it('should close for another reason without sound, drawing or anything to do', async () => {
    at('&close=other');
    fakeApi(routes({ [CLOSE]: { data: closed('OTHER') } }));
    const feedback = fakeFeedback();
    renderWithTexts(<MineScreen />, feedback);

    await userEvent.click(await screen.findByRole('button', { name: 'Cerrar el anuncio' }));

    expect(await heading('El anuncio de Toby está cerrado')).toBeTruthy();
    expect(feedback.play).not.toHaveBeenCalled();
    expect(feedback.vibrate).not.toHaveBeenCalled();
    expect(packIsAway()).toBe(true);
    expect(document.querySelector('main img')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Compartir' })).toBeNull();
  });

  it('should give both reasons the same weight', async () => {
    at('&close=1');
    fakeApi(routes());
    renderWithTexts(<MineScreen />);

    const yes = await screen.findByRole('button', { name: 'Sí, está en casa' });
    const no = screen.getByRole('button', { name: 'No. Cierro por otro motivo' });

    expect(no.className).toBe(yes.className);
    await press('Sigo buscando');
    expect(router.push).toHaveBeenCalledWith(`/es/mine?report=${reportId}`);
  });
});

describe('correcting the report', () => {
  beforeEach(() => at('&edit=1'));

  it('should save and offer to copy it into the profile', async () => {
    const api = fakeApi(
      routes({
        [`PATCH /api/v1/lost-reports/${reportId}`]: {
          data: { ...ownerReport, offerAnimalUpdate: true },
        },
        [`POST /api/v1/lost-reports/${reportId}/update-animal`]: {
          data: (await import('../../testing/fixtures')).animal,
        },
      }),
    );
    renderWithTexts(<MineScreen />);

    await userEvent.click(await screen.findByRole('button', { name: 'Guardar los cambios' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Sí, cambiar su ficha' }));

    expect(await screen.findByText('Ficha actualizada.')).toBeTruthy();
    expect(api.of(`PATCH /api/v1/lost-reports/${reportId}`)[0]!.body).toMatchObject({
      lostAt: '2026-12-21T17:30:00.000Z',
      location: { lat: 37.3836, lng: -6.0021 },
    });
  });

  it('should ask who you are to change the number of a published report', async () => {
    const PUT = `PUT /api/v1/lost-reports/${reportId}/owner-phone`;
    const api = fakeApi(
      routes({
        [PUT]: [{ error: 'REAUTH_REQUIRED', status: 401 }, { status: 204 }],
        'POST /api/v1/auth/reauth/code': { status: 202, data: {} },
        'POST /api/v1/auth/reauth/verify': { status: 204 },
      }),
    );
    renderWithTexts(<MineScreen />);

    await userEvent.type(await screen.findByLabelText('Tu teléfono'), '600000000');
    await press('Guardar el número');
    await userEvent.click(await screen.findByRole('button', { name: 'Mandadme el código' }));
    await userEvent.type(await screen.findByLabelText('Código de 6 cifras'), '123456');

    expect(await screen.findByText('Número guardado.')).toBeTruthy();
    expect(api.of(PUT)[1]!.body).toEqual({ phone: '+34600000000' });
  });
});

describe('the reminder of a report', () => {
  const RENEW = `POST /api/v1/lost-reports/${reportId}/renew`;
  const REOPEN = `POST /api/v1/lost-reports/${reportId}/reopen`;

  it('should keep the report open with one tap', async () => {
    const api = fakeApi(
      routes({
        [REPORTS]: { data: [{ ...ownerReport, reminderCount: 1 }] },
        [RENEW]: { data: { ...ownerReport, reminderCount: 0 } },
      }),
    );
    renderWithTexts(<MineScreen />);

    expect(await heading('¿Sigues buscando a Toby?')).toBeTruthy();
    await press('Sí, sigo buscando');

    expect(await screen.findByText(/sigue en marcha/)).toBeTruthy();
    expect(api.of(RENEW)).toHaveLength(1);
  });

  it('should bring an archived one back, and say when it cannot', async () => {
    const archived = { ...ownerReport, status: 'ARCHIVED' };
    fakeApi(
      routes({
        [REPORTS]: { data: [archived] },
        [REOPEN]: [{ error: 'REPORT_CANNOT_REOPEN', status: 409 }, { data: ownerReport }],
      }),
    );
    renderWithTexts(<MineScreen />);

    await userEvent.click(await screen.findByRole('button', { name: 'Volver a abrirlo' }));
    expect(await screen.findByText(/ya no se puede reabrir/)).toBeTruthy();
    await press('Volver a abrirlo');

    expect(await screen.findByText(/vuelve a estar en marcha/)).toBeTruthy();
  });

  it.each([
    ['REQUESTED', 'Se lo hemos preguntado a la protectora'],
    ['ACCEPTED', 'La protectora confirma que es Toby'],
    ['REJECTED', 'La protectora dice que no es Toby'],
  ] as const)('should say where a claim on a shelter animal stands: %s', async (state, title) => {
    at(`&match=${matchId}`);
    const claimed = { ...held, status: 'ACCEPTED' as const, shelterClaim: { state } };
    fakeApi(
      routes({
        [MATCHES]: { data: [claimed] },
        [CONTACT]: {
          data: {
            kind: 'SHELTER',
            name: 'Protectora de muestra',
            publicEmail: 'hola@example.test',
            scamWarningKey: 'SCAM_WARNING',
          },
        },
      }),
    );
    renderWithTexts(<MineScreen />);

    expect(await heading(title)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /ya está en casa/ }) !== null).toBe(
      state !== 'REJECTED',
    );
  });

  it('should say before answering that a shelter holds the animal', async () => {
    at(`&match=${matchId}`);
    const shelter = { id: reportId, name: 'Protectora de muestra' };
    const atShelter = { ...held, sighting: { ...held.sighting, shelter } };
    fakeApi(routes({ [MATCHES]: { data: [atShelter] } }));
    renderWithTexts(<MineScreen />);

    expect(await screen.findByText(/Lo tiene Protectora de muestra/)).toBeTruthy();
  });
});

import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOSS_DRAFT, loadLoss } from '../../drafts/loss-draft';
import { setOnline, withGeolocation, withPhoneScreen, withPictures } from '../../testing/browser';
import { fakeApi } from '../../testing/fake-api';
import { animal, me, ownerMatch, ownerReport, photo, reportId } from '../../testing/fixtures';
import { router, setQuery } from '../../testing/navigation';
import { fakeFeedback, renderWithTexts } from '../../testing/render';
import { forgetCheck, signedIn } from '../account/useSession';
import { LossFlow } from './LossFlow';

vi.mock('../../ui/map/MapView', () => import('../../testing/fake-map'));
vi.mock('next/navigation', () => import('../../testing/navigation'));

const withPhoto = { ...animal, photos: [photo] };
const draftReport = { ...ownerReport, status: 'DRAFT', code: null, publishedAt: null };
const PUBLISH = `POST /api/v1/lost-reports/${reportId}/publish`;

/** The API of a publication that goes well. */
const routes = (extra: Parameters<typeof fakeApi>[0] = {}) => ({
  'GET /api/v1/me': { data: me },
  'GET /api/v1/animals': { data: [withPhoto] },
  'POST /api/v1/lost-reports': { status: 201, data: draftReport },
  [`PATCH /api/v1/lost-reports/${reportId}`]: {
    data: { ...draftReport, offerAnimalUpdate: false },
  },
  [`GET /api/v1/lost-reports/${reportId}/matches`]: { data: [] },
  [`GET /api/v1/lost-reports/${reportId}`]: { data: draftReport },
  [PUBLISH]: { data: ownerReport },
  ...extra,
});

const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const heading = (name: string | RegExp) => screen.findByRole('heading', { name });
const choose = (name: string) => userEvent.click(screen.getByRole('radio', { name }));

async function whereAndWhen() {
  await press('Estoy aquí');
  await screen.findByText('Donde estás ahora');
  // Where the phone is need not be where it was lost: one line says how to move it.
  expect(screen.getByText(/^Si fue en otro sitio, mueve el mapa\./)).toBeTruthy();
  expect(screen.queryByText(/Mueve el mapa hasta el sitio/)).toBeNull();
  await choose('Hace una hora');
  await press('Publicar el anuncio');
}

beforeEach(() => {
  setQuery('');
  withGeolocation({ lat: 37.3836, lng: -6.0021 });
  withPictures();
  window.history.replaceState(null, '');
});

afterEach(() => {
  setOnline(true);
  localStorage.clear();
  vi.clearAllMocks();
});

describe('a loss told from a profile', () => {
  beforeEach(() => {
    signedIn(me);
    forgetCheck();
  });

  it('should publish after the face, the place and the time', async () => {
    const api = fakeApi(routes());
    const feedback = fakeFeedback();
    renderWithTexts(<LossFlow />, feedback);

    await userEvent.click(await screen.findByRole('button', { name: /Toby/ }));
    await whereAndWhen();

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith(`/es/lost?published=${reportId}`),
    );
    expect(api.of('POST /api/v1/lost-reports')[0]!.body).toEqual({ animalId: animal.id });
    expect(api.of(`PATCH /api/v1/lost-reports/${reportId}`)[0]!.body).toMatchObject({
      location: { lat: 37.3836, lng: -6.0021, source: 'DEVICE' },
    });
    expect(api.of(PUBLISH)[0]!.headers.get('idempotency-key')).toBeTruthy();
    expect(feedback.vibrate).toHaveBeenCalledWith('success');
    expect(feedback.play).not.toHaveBeenCalled();
    expect(loadLoss()).toBeNull();
  });

  it('should show what looks like the animal before publishing', async () => {
    const api = fakeApi(
      routes({
        [`GET /api/v1/lost-reports/${reportId}/matches`]: { data: [ownerMatch] },
        [`POST /api/v1/matches/${ownerMatch.id}/decision`]: {
          data: { match: { ...ownerMatch, status: 'UNSURE' } },
        },
      }),
    );
    renderWithTexts(<LossFlow />);

    await userEvent.click(await screen.findByRole('button', { name: /Toby/ }));
    await whereAndWhen();

    await heading('Antes de publicar, mira esto');
    expect(screen.queryByRole('button', { name: 'Es Toby' })).toBeNull();
    // The back button of Android presses whatever is marked as the way back.
    expect(screen.getByRole('button', { name: 'Atrás' }).hasAttribute('data-back')).toBe(true);
    await press('No lo sé');
    await screen.findByRole('button', { name: 'Cambiar' });
    expect(api.of(PUBLISH)).toHaveLength(0);
    await press('Publicar el anuncio');

    await waitFor(() => expect(api.of(PUBLISH)).toHaveLength(1));
  });

  it('should keep it without signal and finish when it comes back', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = fakeApi(
      routes({
        [PUBLISH]: ['network', 'network', 'network', { data: ownerReport }],
      }),
    );
    const feedback = fakeFeedback();
    renderWithTexts(<LossFlow />, feedback);

    await userEvent.click(await screen.findByRole('button', { name: /Toby/ }));
    await whereAndWhen();
    await act(() => vi.advanceTimersByTimeAsync(5000));

    // Two more attempts are made first, a few seconds apart.
    await screen.findByRole('heading', { name: 'El anuncio no ha salido' }, { timeout: 5000 });
    expect(loadLoss()?.reportId).toBe(reportId);
    expect(feedback.vibrate).toHaveBeenLastCalledWith('error');
    act(() => setOnline(true));

    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    const keys = api.of(PUBLISH).map((call) => call.headers.get('idempotency-key'));
    expect(new Set(keys).size).toBe(1);
    expect(api.of('POST /api/v1/lost-reports')).toHaveLength(1);
  });

  it('should say that it did not go out after the suggestions, and only publish again', async () => {
    // A refusal is not tried again on its own, so the failure shows at once.
    const api = fakeApi(
      routes({
        [`GET /api/v1/lost-reports/${reportId}/matches`]: { data: [ownerMatch] },
        [PUBLISH]: [{ error: 'TOO_MANY_REQUESTS', status: 429 }, { data: ownerReport }],
      }),
    );
    renderWithTexts(<LossFlow />);

    await userEvent.click(await screen.findByRole('button', { name: /Toby/ }));
    await whereAndWhen();
    await heading('Antes de publicar, mira esto');
    await press('Publicar el anuncio');

    await heading('El anuncio no ha salido');
    await press('Volver a intentarlo');
    // It does not go back to the suggestions while it sends.
    expect(screen.queryByRole('heading', { name: 'Antes de publicar, mira esto' })).toBeNull();

    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    expect(api.of(`GET /api/v1/lost-reports/${reportId}/matches`)).toHaveLength(1);
  });

  it('should lead to the report when the animal already has one', async () => {
    fakeApi(
      routes({
        'GET /api/v1/animals': {
          data: [
            {
              ...withPhoto,
              reports: [{ id: reportId, code: 'L-7K2QX', status: 'OPEN', lostAt: null }],
            },
          ],
        },
      }),
    );
    renderWithTexts(<LossFlow />);

    const link = await screen.findByRole('link', { name: /Toby/ });

    expect(link.getAttribute('href')).toBe(`/es/mine?report=${reportId}`);
  });

  it('should go on from the profile named in the address', async () => {
    setQuery(`animal=${animal.id}`);
    fakeApi(routes());
    renderWithTexts(<LossFlow />);

    expect(await heading('¿Por dónde se perdió Toby?')).toBeTruthy();
    expect(screen.queryByText(/cuatro pasos/)).toBeNull();
  });

  it('should ask for what the profile lacks, and no more', async () => {
    fakeApi(routes({ 'GET /api/v1/animals': { data: [animal] } }));
    renderWithTexts(<LossFlow />);

    await userEvent.click(await screen.findByRole('button', { name: /Toby/ }));

    expect(await heading('Una foto de Toby')).toBeTruthy();
  });
});

describe('a loss told from scratch', () => {
  const sign = {
    'POST /api/v1/auth/code': {
      status: 202,
      data: { requestId: '01890000-0000-7000-8000-0000000000d1' },
    },
    'POST /api/v1/auth/code/verify': { data: { me, isNewAccount: true } },
  };

  const toby = () => new File(['x'], 'toby.jpg', { type: 'image/jpeg' });
  const aDog = async () => {
    await choose('Perro');
    await press('Seguir');
  };

  async function untilPlace() {
    await press('Seguir');
    expect(screen.getByText('Elige perro o gato.')).toBeTruthy();
    // Whoever cannot see it is taken there too.
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Perro' }));
    await choose('Perro');
    await userEvent.type(screen.getByLabelText('¿Cómo se llama?'), 'Toby');
    await press('Seguir');
    await press('Seguir');
    expect(screen.getByText(/^Hace falta una foto/)).toBeTruthy();
    await userEvent.upload(screen.getByLabelText(/Elegir o hacer una foto/), toby());
    await screen.findByLabelText(/Cambiar la foto/);
    await press('Seguir');
    await press('Seguir');
    expect(screen.getByText('Elige al menos un color.')).toBeTruthy();
    expect(screen.getByText('Elige un tamaño, aunque sea a ojo.')).toBeTruthy();
    await press('Marrón');
    await choose('Mediano');
    await press('Seguir');
  }

  it('should ask for the account last and then publish by itself', async () => {
    const api = fakeApi(
      routes({
        ...sign,
        'GET /api/v1/animals': { data: [] },
        [`POST /api/v1/lost-reports/${reportId}/photos`]: { status: 201, data: photo },
      }),
    );
    renderWithTexts(<LossFlow />);

    await untilPlace();
    await whereAndWhen();
    await heading('Tu correo, para publicar');
    expect(screen.getByRole('button', { name: /^Volver a/ }).hasAttribute('data-back')).toBe(true);
    // Nothing is made in the API before knowing whose it is.
    expect(api.of('POST /api/v1/lost-reports')).toHaveLength(0);

    await userEvent.type(screen.getByLabelText('Tu correo'), 'marta@example.test');
    await press('Mandadme un código');
    await userEvent.type(await screen.findByLabelText('Código de 6 cifras'), '123456');

    await waitFor(() => expect(api.of(PUBLISH)).toHaveLength(1));
    expect(api.of('POST /api/v1/lost-reports')[0]!.body).toMatchObject({
      animal: { species: 'DOG', name: 'Toby', colors: ['BROWN'], size: 'MEDIUM' },
    });
    // Keeping the photo on the new profile is for the API to do.
    expect(api.of(`POST /api/v1/lost-reports/${reportId}/update-animal`)).toHaveLength(0);
  }, 20_000);

  it('should bring back what was written after leaving', async () => {
    renderWithTexts(<LossFlow />);
    await aDog();

    const again = loadLoss();

    expect(again?.values.species).toBe('DOG');
    expect(again?.step).toBe('photo');
  });

  it('should offer to start again over what was recovered', async () => {
    const first = renderWithTexts(<LossFlow />);
    await choose('Gato');
    await press('Seguir');
    first.unmount();
    renderWithTexts(<LossFlow />);

    await press('Empezar de nuevo');

    expect(await heading('¿Qué animal se ha perdido?')).toBeTruthy();
    expect(loadLoss()).toBeNull();
  });

  it('should take up what another tab wrote', async () => {
    renderWithTexts(<LossFlow />);
    await aDog();
    const other = { ...loadLoss()!, step: 'traits' as const };

    act(() => {
      localStorage.setItem(`org.example.levy:${LOSS_DRAFT}`, JSON.stringify(other));
      window.dispatchEvent(new StorageEvent('storage', { key: `org.example.levy:${LOSS_DRAFT}` }));
    });

    expect(await heading('¿Cómo es tu animal?')).toBeTruthy();
  });

  it('should show how it is looking, and keep out of it what is not public', async () => {
    fakeApi({
      'GET /api/v1/geocoding/suggestions': {
        data: [{ label: 'CALLE BETIS 7, Sevilla', areaLabel: 'Sevilla', lat: 37.38, lng: -5.99 }],
      },
    });
    renderWithTexts(<LossFlow />);
    const preview = () => screen.getByRole('region', { name: 'Así va quedando' });
    expect(within(preview()).getByText('Su nombre')).toBeTruthy();
    expect(within(preview()).getByText('Aquí irá su foto')).toBeTruthy();

    await untilPlace();
    expect(within(preview()).getByText('Toby')).toBeTruthy();
    expect(within(preview()).getByText('Perro mediano, marrón')).toBeTruthy();
    expect(within(preview()).getByRole('img', { name: 'La foto que has puesto' })).toBeTruthy();

    await userEvent.type(screen.getByLabelText('Buscar una dirección'), 'betis');
    await userEvent.click(await screen.findByRole('button', { name: /CALLE BETIS 7/ }));
    await choose('Hace una hora');
    await userEvent.click(screen.getByRole('switch', { name: /Que puedan llamarme/ }));
    await userEvent.type(screen.getByLabelText('Tu teléfono'), '600123456');

    expect(within(preview()).getByText('Sevilla')).toBeTruthy();
    expect(within(preview()).getByText(/^Hoy|^Ayer/)).toBeTruthy();
    expect(preview().textContent).not.toMatch(/BETIS|600/);
    expect(within(preview()).getByText(/^El sitio exacto/)).toBeTruthy();
    expect(within(preview()).getByText(/^Tu teléfono: solo lo ve quien lo pida/)).toBeTruthy();
  }, 20_000);

  it('should leave it folded on a phone, one thing at a time', () => {
    withPhoneScreen();
    renderWithTexts(<LossFlow />);

    expect(screen.queryByRole('region', { name: 'Así va quedando' })).toBeNull();
    expect(screen.getByText('Así va quedando').closest('details')!.open).toBe(false);
  });

  it('should only say the end of a chip number, and open what hides a mistake', async () => {
    renderWithTexts(<LossFlow />);
    await aDog();
    await userEvent.upload(screen.getByLabelText(/Elegir o hacer una foto/), toby());
    // Changing it asks for the other at once, and takes nothing away until it comes.
    await userEvent.upload(await screen.findByLabelText(/Cambiar la foto/), toby());
    expect(screen.queryByLabelText(/Elegir o hacer una foto/)).toBeNull();
    await screen.findByLabelText(/Cambiar la foto/);
    await press('Seguir');
    await press('Canela');
    await choose('Grande');
    const chip = screen.getByLabelText('Número de chip');
    const more = chip.closest('details')!;
    await userEvent.type(chip, '9410');
    await press('Seguir');
    expect(more.open).toBe(true);
    expect(screen.getByText(/tiene 15 cifras/)).toBeTruthy();

    await userEvent.type(chip, '00000000471');
    const preview = screen.getByRole('region', { name: 'Así va quedando' });
    expect(preview.textContent).not.toContain('9410');
    expect(within(preview).getByText(/salen las cuatro últimas cifras/)).toBeTruthy();
    await userEvent.type(screen.getByLabelText('Algo que lo distinga'), 'Llama al 600 000 000');
    await press('Seguir');
    expect(screen.getByText(/^Aquí no pongas teléfonos/)).toBeTruthy();
    await userEvent.clear(screen.getByLabelText('Algo que lo distinga'));
    await press('Seguir');
    expect(await heading('Dónde y cuándo')).toBeTruthy();
  }, 20_000);

  it('should go back to a step that is done, with everything still there', async () => {
    renderWithTexts(<LossFlow />);
    await untilPlace();

    await press(/^Qué animal es/);

    expect(screen.getByLabelText<HTMLInputElement>('¿Cómo se llama?').value).toBe('Toby');
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Perro' }).checked).toBe(true);
  });
});

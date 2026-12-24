import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyDraft, loadDraft, saveDraft } from '../../drafts/sighting-draft';
import {
  setOnline,
  withGeolocation,
  withPhoneScreen,
  withPictures,
  withSlowPictures,
} from '../../testing/browser';
import { dataOf, fakeApi } from '../../testing/fake-api';
import { created, explanation, openReport, ownSighting } from '../../testing/fixtures';
import { router, setQuery } from '../../testing/navigation';
import { fakeFeedback, renderWithTexts } from '../../testing/render';
import { keptSession } from './session';
import { SightingFlow } from './SightingFlow';

vi.mock('../../ui/map/MapView', () => import('../../testing/fake-map'));
vi.mock('next/navigation', () => import('../../testing/navigation'));
const captcha = vi.hoisted(() => ({ prepare: vi.fn(), take: vi.fn() }));
vi.mock('../../api/captcha', () => ({ captchaSource: () => captcha }));

const SEND = 'POST /api/v1/sightings';

beforeEach(() => {
  captcha.take.mockResolvedValue('solved');
  setQuery('');
  withGeolocation({ lat: 37.3836, lng: -6.0021 });
  window.history.replaceState(null, '');
});

afterEach(() => {
  setOnline(true);
  localStorage.clear();
  sessionStorage.clear();
  vi.clearAllMocks();
});

const press = (name: RegExp | string) => userEvent.click(screen.getByRole('button', { name }));
const heading = (name: RegExp | string) => screen.findByRole('heading', { name });

/** The two first answers: whether it is with them, and what it is. */
const pick = async (species: 'Perro' | 'Gato') => {
  await userEvent.click(screen.getByRole('radio', { name: species }));
  await press('Seguir');
};
const saw = async (species: 'Perro' | 'Gato') => {
  await press(/No, he visto un animal suelto/);
  await pick(species);
};

/** The questions of somebody who only saw it. */
async function toContact() {
  await saw('Perro');
  await press('Estoy aquí');
  await screen.findByText('Donde estás ahora');
  await press('Seguir');
  await press('Seguir sin foto');
}

describe('telling that an animal was seen', () => {
  it('should publish with what four questions gave and thank', async () => {
    const api = fakeApi({ [SEND]: { data: created() } });
    renderWithTexts(<SightingFlow />);

    await toContact();
    await press('Enviar el aviso');

    expect(await heading('Gracias por avisar')).toBeTruthy();
    expect(dataOf(api.of(SEND)[0]!)).toMatchObject({
      species: 'DOG',
      inCustody: false,
      location: { lat: 37.3836, lng: -6.0021, source: 'DEVICE' },
      captcha: 'solved',
    });
    expect(api.of(SEND)[0]!.headers.get('idempotency-key')).toMatch(/^[\w-]{36}$/);
    expect(loadDraft()).toBeNull();
    expect(keptSession()).toEqual({
      sightingId: created().sighting.id,
      sightingToken: 'session-token',
    });
    expect(screen.getByRole('link', { name: 'Corregirlo o cerrarlo' }).getAttribute('href')).toBe(
      '/e',
    );
    expect(screen.getByText(/se quita solo el 6 de enero/)).toBeTruthy();
  });

  it('should mark its way back, which the back button of Android presses', async () => {
    renderWithTexts(<SightingFlow />);

    await saw('Perro');

    expect(screen.getByRole('button', { name: 'Atrás' }).hasAttribute('data-back')).toBe(true);
  });

  it('should ask which animal before moving on', async () => {
    renderWithTexts(<SightingFlow />);

    await press(/No, he visto un animal suelto/);
    await press('Seguir');

    expect(screen.getByText('Elige perro o gato.')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Perro' }));
    await pick('Gato');
    expect(await heading('¿Dónde y cuándo?')).toBeTruthy();
  });

  it.each([
    ['found', 'He encontrado un animal', 'Solo lo he visto', 'He visto un animal'],
    ['seen', 'He visto un animal', 'Lo he encontrado', 'He encontrado un animal'],
  ])(
    'should come with its answer given, and let it change: %s',
    async (kind, title, other, then) => {
      setQuery(`kind=${kind}`);
      renderWithTexts(<SightingFlow />);

      expect(await heading(title)).toBeTruthy();
      // The answer leaves the address, or it would come back on every reload.
      expect(router.replace).toHaveBeenCalledWith('/es/sighting', { scroll: false });
      // On its own it is no draft: nothing has been told yet.
      expect(loadDraft()).toBeNull();

      await press(other);
      expect(await heading(then)).toBeTruthy();
      await pick('Perro');
      expect(loadDraft()).toMatchObject({ inCustody: kind === 'seen', species: 'DOG', step: 2 });
    },
  );

  it('should keep what was told when the other entry is pressed', async () => {
    saveDraft({ ...emptyDraft(), step: 2, species: 'CAT', inCustody: false });
    setQuery('kind=found');
    renderWithTexts(<SightingFlow />);

    expect(await heading('He encontrado un animal')).toBeTruthy();
    expect(screen.getByRole('heading', { name: '¿Dónde lo encontraste?' })).toBeTruthy();
    expect(screen.getByText('Hemos recuperado lo que llevabas.')).toBeTruthy();
  });

  it('should show how it is looking, and keep out of it what is not public', async () => {
    withPictures();
    setQuery('kind=found');
    fakeApi({
      'GET /api/v1/geocoding/suggestions': {
        data: [{ label: 'CALLE BETIS 7, Sevilla', areaLabel: 'Sevilla', lat: 37.38, lng: -5.99 }],
      },
    });
    renderWithTexts(<SightingFlow />);
    const preview = () => screen.getByRole('region', { name: 'Así va quedando' });
    expect(within(preview()).getByText('Perro o gato')).toBeTruthy();

    await pick('Perro');
    expect(within(preview()).getByText('Perro encontrado')).toBeTruthy();
    await userEvent.type(screen.getByLabelText('Buscar una dirección'), 'betis');
    await userEvent.click(await screen.findByRole('button', { name: /CALLE BETIS 7/ }));
    await press('Seguir');
    await userEvent.upload(
      screen.getByLabelText(/Hacer o elegir una foto/),
      new File(['x'], 'dog.jpg', { type: 'image/jpeg' }),
    );
    await screen.findByRole('button', { name: 'Quitar la foto' });
    await userEvent.type(screen.getByLabelText(/que ayude/), 'Es muy manso');
    await userEvent.type(screen.getByLabelText(/Número de chip/), '941000000000471');
    await press('Seguir');
    await userEvent.click(screen.getByRole('radio', { name: 'En mi casa' }));
    await userEvent.type(screen.getByLabelText('Teléfono'), '600123456');
    await userEvent.type(screen.getByLabelText('Correo (opcional)'), 'ana@example.test');

    expect(within(preview()).getByText('Es muy manso')).toBeTruthy();
    expect(within(preview()).getByText('Sevilla')).toBeTruthy();
    expect(preview().textContent).not.toMatch(/BETIS|600|ana@|941|En mi casa/);
    for (const kept of [
      /^El sitio exacto/,
      /^Tu teléfono y tu correo/,
      /^Dónde lo tienes/,
      /chip/,
    ]) {
      expect(within(preview()).getByText(kept)).toBeTruthy();
    }
  }, 20_000);

  it('should need a place, taken from the map only from close', async () => {
    withPhoneScreen();
    renderWithTexts(<SightingFlow />);
    await saw('Gato');

    await press('Seguir');
    expect(screen.getByText(/Falta decir dónde/)).toBeTruthy();
    // With no place there is no map in the way: it is asked for.
    expect(screen.queryByRole('group', { name: 'Mapa para marcar dónde lo viste' })).toBeNull();
    await press('Marcarlo en el mapa');
    expect(screen.queryByRole('button', { name: 'Marcarlo en el mapa' })).toBeNull();
    await press('fly there');
    await press('point from far away');
    await press('Seguir');
    expect(screen.getByText(/Falta decir dónde/)).toBeTruthy();

    await press('point at the map');
    expect(screen.getByText('El centro del círculo')).toBeTruthy();
    await press('point at the map');
    await press('Cambiar');
    expect(screen.getByLabelText('Buscar una dirección')).toBeTruthy();
    await press('Seguir');
    expect(await heading('Una foto y cómo es')).toBeTruthy();
    expect(loadDraft()?.location).toMatchObject({ source: 'ADDRESS', lat: 37.39 });
  });

  it('should show the map on a phone once there is a place', async () => {
    withPhoneScreen();
    renderWithTexts(<SightingFlow />);
    await saw('Gato');
    expect(screen.queryByRole('group', { name: 'Mapa para marcar dónde lo viste' })).toBeNull();

    await press('Estoy aquí');

    expect(
      await screen.findByRole('group', { name: 'Mapa para marcar dónde lo viste' }),
    ).toBeTruthy();
  });

  it('should take a chosen address and a typed moment', async () => {
    const api = fakeApi({
      'GET /api/v1/geocoding/suggestions': {
        data: [{ label: 'CALLE BETIS, Sevilla', areaLabel: 'Sevilla', lat: 37.38, lng: -5.99 }],
      },
      [SEND]: { data: created() },
    });
    renderWithTexts(<SightingFlow />);
    await saw('Perro');
    await userEvent.type(screen.getByLabelText('Buscar una dirección'), 'calle betis');
    await userEvent.click(await screen.findByRole('button', { name: /CALLE BETIS/ }));
    // The suggestion is gone: the keyboard goes on from what took its place.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cambiar' }));

    await userEvent.click(screen.getByRole('radio', { name: 'En otro momento' }));
    await press('Seguir');
    expect(screen.getByText(/Pon el día y la hora/)).toBeTruthy();
    const field = screen.getByLabelText('Día y hora');
    fireEvent.change(field, { target: { value: '2099-01-01T10:00' } });
    await press('Seguir');
    expect(screen.getByText('Esa hora todavía no ha llegado.')).toBeTruthy();
    fireEvent.change(field, { target: { value: '' } });
    fireEvent.change(field, { target: { value: '2026-12-20T10:00' } });
    await press('Seguir');
    await press('Seguir sin foto');
    await press('Enviar el aviso');

    await heading('Gracias por avisar');
    expect(dataOf(api.of(SEND)[0]!)).toMatchObject({
      areaLabel: 'Sevilla',
      occurredAt: new Date('2026-12-20T10:00').toISOString(),
    });
  });

  it('should wait for the photo before leaving its step', async () => {
    const finish = withSlowPictures();
    fakeApi({});
    renderWithTexts(<SightingFlow />);
    await saw('Perro');
    await press('Estoy aquí');
    await press('Seguir');
    await userEvent.upload(
      screen.getByLabelText(/Hacer o elegir una foto/),
      new File(['x'], 'dog.jpg', { type: 'image/jpeg' }),
    );

    await press('Seguir sin foto');
    expect(screen.queryByRole('button', { name: 'Enviar el aviso' })).toBeNull();

    act(() => finish());
    await screen.findByRole('button', { name: 'Quitar la foto' });
    await press('Seguir');
    expect(screen.getByRole('button', { name: 'Enviar el aviso' })).toBeTruthy();
  });

  it('should ask whoever holds it for a way to reach them and where it is', async () => {
    const held = created({ sighting: { ...ownSighting, inCustody: true } });
    const api = fakeApi({ [SEND]: { data: held } });
    withPictures();
    renderWithTexts(<SightingFlow />);
    await press(/Sí, he encontrado un animal/);
    await pick('Perro');
    await press('Estoy aquí');
    await press('Seguir');
    await userEvent.upload(
      screen.getByLabelText(/Hacer o elegir una foto/),
      new File(['x'], 'dog.jpg', { type: 'image/jpeg' }),
    );
    await userEvent.click(await screen.findByRole('switch', { name: /desagradable/ }));
    await userEvent.type(screen.getByLabelText(/que ayude/), 'llama al 600 000 000');
    await press('Seguir');
    expect(screen.getByText(/Aquí no pongas teléfonos/)).toBeTruthy();
    await userEvent.clear(screen.getByLabelText(/que ayude/));
    await userEvent.type(screen.getByLabelText(/Número de chip/), '12');
    await press('Seguir');
    expect(screen.getByText(/tiene 15 cifras/)).toBeTruthy();
    await userEvent.clear(screen.getByLabelText(/Número de chip/));
    await press('Negro');
    await userEvent.click(screen.getByRole('radio', { name: 'Grande' }));
    await press('Añadir pelo, sexo, collar y señas');
    await userEvent.click(screen.getByRole('radio', { name: 'Sí' }));
    await press('Cojea');
    await press('Seguir');

    await press('Enviar el aviso');
    expect(screen.getByText('Di dónde está ahora.')).toBeTruthy();
    expect(screen.getByText(/deja un teléfono o un correo/)).toBeTruthy();
    await userEvent.click(screen.getByRole('radio', { name: 'En un veterinario' }));
    await userEvent.type(screen.getByLabelText('Teléfono'), '600000000');
    expect(screen.getByText(/así te preguntamos antes de dar tu teléfono/)).toBeTruthy();
    await press('Enviar el aviso');

    await heading('Gracias por avisar');
    const call = api.of(SEND)[0]!;
    expect(dataOf(call)).toMatchObject({
      inCustody: true,
      currentLocation: 'VET',
      contact: { phone: '+34600000000' },
      colors: ['BLACK'],
      size: 'LARGE',
      collar: 'YES',
      marks: ['LIMPS'],
      sensitive: true,
    });
    expect((call.body as FormData).get('photo')).toBeInstanceOf(Blob);
    expect(screen.getByText('Lleva el animal a leer el chip')).toBeTruthy();
  }, 20_000);

  it('should let a photo be refused and removed', async () => {
    withPictures();
    renderWithTexts(<SightingFlow />);
    await saw('Perro');
    await press('Estoy aquí');
    await press('Seguir');
    const input = screen.getByLabelText(/Hacer o elegir una foto/);

    fireEvent.change(input, { target: { files: [] } });
    fireEvent.change(input, {
      target: { files: [new File(['x'], 'a.txt', { type: 'text/plain' })] },
    });
    expect(await screen.findByText(/No podemos leer esa foto/)).toBeTruthy();

    fireEvent.change(input, {
      target: { files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] },
    });
    await userEvent.click(await screen.findByRole('button', { name: /Toca su cara/ }));
    await press('Quitar la foto');
    expect(screen.getByLabelText(/Hacer o elegir una foto/)).toBeTruthy();
    expect(loadDraft()?.photo).toBeUndefined();
  });

  it('should ask whether it is one of the lost ones and tell that family', async () => {
    const other = { ...openReport, code: 'L-22222', name: null, photos: [] };
    const api = fakeApi({
      [SEND]: {
        data: created({
          candidates: [
            { report: openReport, score: 85, explanation },
            { report: other, score: null, explanation },
          ],
        }),
      },
      'POST /api/v1/sightings/01890000-0000-7000-8000-000000000043/links': [
        { error: 'REPORT_NOT_A_CANDIDATE', status: 409 },
        { data: created().sighting },
      ],
    });
    renderWithTexts(<SightingFlow />);
    await toContact();
    await press('Enviar el aviso');

    await heading('¿Es alguno de estos?');
    expect(screen.getByText('85 % de parecido')).toBeTruthy();
    await press('Creo que es Toby');
    expect(await screen.findByText(/no está entre los que puedes elegir/)).toBeTruthy();
    await press('Creo que es Toby');
    expect(await screen.findByText(/Ya se lo hemos dicho/)).toBeTruthy();
    expect(api.calls.at(-1)).toMatchObject({ body: { reportCodes: ['L-7K2QX'] } });
    expect(api.calls.at(-1)!.headers.get('x-sighting-token')).toBe('session-token');

    await press('Terminar');
    expect(await screen.findByText('La familia ya tiene tu aviso.')).toBeTruthy();
    await press('Avisar de otro animal');
    expect(await heading('¿Lo tienes contigo?')).toBeTruthy();
  });

  it('should show the three most alike, and the rest when asked', async () => {
    // As the API orders them: the most alike first.
    const candidates = ['Uno', 'Dos', 'Tres', 'Cuatro', 'Cinco'].map((name, index) => ({
      report: { ...openReport, code: `L-2222${index + 2}`, name },
      score: 70 - index,
      explanation,
    }));
    fakeApi({ [SEND]: { data: created({ candidates }) } });
    renderWithTexts(<SightingFlow />);
    await toContact();
    await press('Enviar el aviso');
    await heading('¿Es alguno de estos?');
    const names = () =>
      screen.getAllByRole('button', { name: /^Creo que es/ }).map((button) => button.textContent);

    expect(names()).toEqual(['Creo que es Uno', 'Creo que es Dos', 'Creo que es Tres']);

    await press('Ver más');

    expect(names()).toHaveLength(5);
    expect(screen.queryByRole('button', { name: 'Ver más' })).toBeNull();
    // What appeared is where the reader is taken.
    expect(document.activeElement?.textContent).toBe('Cuatro');
  });

  it('should thank without linking when none rings a bell', async () => {
    fakeApi({
      [SEND]: { data: created({ candidates: [{ report: openReport, score: 50, explanation }] }) },
    });
    renderWithTexts(<SightingFlow />);
    await toContact();
    await press('Enviar el aviso');
    await heading('¿Es alguno de estos?');

    await press('Ninguno se parece');

    expect(await heading('Gracias por avisar')).toBeTruthy();
    expect(screen.queryByText('La familia ya tiene tu aviso.')).toBeNull();
  });

  it('should start from the page of a report and say when it could not link', async () => {
    setQuery('report=l-7k2qx');
    const api = fakeApi({
      'GET /api/v1/public/lost-reports/L-7K2QX': { data: openReport },
      [SEND]: { data: created({ notLinkedReason: 'LOW_SCORE' }) },
    });
    renderWithTexts(<SightingFlow />);

    expect(await screen.findByText(/^Vas a avisar a la familia de Toby/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Volver a su anuncio' }).getAttribute('href')).toBe(
      '/es/L-7K2QX',
    );
    // What the page already says is not asked, but it can be put right.
    await press(/No, he visto un animal suelto/);
    expect(await heading('¿Dónde y cuándo?')).toBeTruthy();
    await press(/^Qué animal es/);
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Perro' }).checked).toBe(true);
    await press('Seguir');
    await press('Estoy aquí');
    await press('Seguir');
    // Nothing more is asked than of anybody else.
    expect(screen.getByRole('button', { name: /pelo, sexo/ }).getAttribute('aria-expanded')).toBe(
      'false',
    );
    await press('Seguir sin foto');
    await press('Enviar el aviso');

    expect(await screen.findByText(/va por su cuenta/)).toBeTruthy();
    expect(dataOf(api.of(SEND)[0]!)).toMatchObject({ fromReportCode: 'L-7K2QX' });
  });

  it('should ask where at once when the page already said what it is', async () => {
    fakeApi({ 'GET /api/v1/public/lost-reports/L-7K2QX': { data: openReport } });
    setQuery('report=L-7K2QX&kind=found');
    renderWithTexts(<SightingFlow />);

    expect(await heading('¿Dónde lo encontraste?')).toBeTruthy();
  });

  it('should recover nothing when the page of a report was only opened', async () => {
    fakeApi({ 'GET /api/v1/public/lost-reports/L-7K2QX': { data: openReport } });
    setQuery('report=L-7K2QX');
    const first = renderWithTexts(<SightingFlow />);
    await screen.findByText(/Vas a avisar a la familia de/);
    act(() => void window.dispatchEvent(new PopStateEvent('popstate', { state: null })));
    first.unmount();

    renderWithTexts(<SightingFlow />);
    expect(await heading('¿Lo tienes contigo?')).toBeTruthy();
    expect(screen.queryByText('Hemos recuperado lo que llevabas.')).toBeNull();
  });

  it('should go back one question, with the button or the phone', async () => {
    renderWithTexts(<SightingFlow />);
    await toContact();
    const popped = (state: unknown) =>
      act(() => void window.dispatchEvent(new PopStateEvent('popstate', { state })));

    const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined);
    await press('Atrás');
    expect(back).toHaveBeenCalled();
    popped({ sightingStep: 2 });
    expect(await heading('¿Dónde y cuándo?')).toBeTruthy();
    popped(null);
    expect(await heading('¿Lo tienes contigo?')).toBeTruthy();
  });

  it('should come back where it was left, and let it start over', async () => {
    saveDraft({
      ...emptyDraft(),
      step: 4,
      species: 'DOG',
      inCustody: false,
      phone: '600000000',
      occurredAt: '2026-12-23T10:00:00.000Z',
      location: { lat: 37, lng: -6, source: 'DEVICE' },
    });
    renderWithTexts(<SightingFlow />);

    expect(screen.getByLabelText<HTMLInputElement>('Teléfono (opcional)').value).toBe('600000000');
    expect(screen.getByText('Hemos recuperado lo que llevabas.')).toBeTruthy();
    await press('Atrás');
    expect(await heading('Una foto y cómo es')).toBeTruthy();
    await press('Empezar de nuevo');
    expect(await heading('¿Lo tienes contigo?')).toBeTruthy();
    expect(loadDraft()).toBeNull();
  });

  it('should warn when this browser keeps no drafts', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    renderWithTexts(<SightingFlow />);
    await saw('Perro');

    expect(screen.getByText(/no guarda borradores/)).toBeTruthy();
  });
});

describe('a bad connection', () => {
  it('should keep it and send it by itself when the signal returns', async () => {
    const api = fakeApi({ [SEND]: 'network' });
    const feedback = fakeFeedback();
    renderWithTexts(<SightingFlow />, feedback);
    await toContact();

    act(() => setOnline(false));
    await press('Enviar el aviso');

    expect(await heading('El aviso no se ha enviado')).toBeTruthy();
    expect(screen.getByText(/lo enviaremos cuando vuelva la señal/)).toBeTruthy();
    const key = loadDraft()?.key;
    expect(feedback.vibrate).toHaveBeenLastCalledWith('error');

    api.routes[SEND] = { data: created() };
    act(() => setOnline(true));

    expect(await heading('Gracias por avisar')).toBeTruthy();
    expect(feedback.vibrate).toHaveBeenLastCalledWith('success');
    const keys = api.of(SEND).map((call) => call.headers.get('idempotency-key'));
    expect(new Set(keys)).toEqual(new Set([key]));
  });

  it('should solve the check again when it went stale', async () => {
    const api = fakeApi({ [SEND]: [{ error: 'CAPTCHA_INVALID' }, { data: created() }] });
    renderWithTexts(<SightingFlow />);
    await toContact();
    await press('Enviar el aviso');

    expect(await heading('Gracias por avisar')).toBeTruthy();
    expect(api.of(SEND)).toHaveLength(2);
    expect(captcha.take).toHaveBeenCalledTimes(2);
  });

  it('should explain a refusal and go to the part to change', async () => {
    fakeApi({ [SEND]: { error: 'OUTSIDE_ACTIVE_COUNTRY', status: 409 } });
    renderWithTexts(<SightingFlow />);
    await toContact();
    await press('Enviar el aviso');

    expect(await screen.findByText(/solo se puede publicar en España/)).toBeTruthy();
    await press('Cambiar el sitio');
    expect(await heading('¿Dónde y cuándo?')).toBeTruthy();
  });

  it('should offer to try again after an unexplained failure', async () => {
    const api = fakeApi({ [SEND]: { data: created() } });
    captcha.take.mockRejectedValueOnce(new Error('broken'));
    renderWithTexts(<SightingFlow />);
    await toContact();
    await press('Enviar el aviso');

    await heading('El aviso no se ha enviado');
    await press('Revisar los datos');
    await press('Enviar el aviso');

    expect(await heading('Gracias por avisar')).toBeTruthy();
    expect(api.of(SEND)).toHaveLength(1);
  });

  it('should send without the photo when the account has no room for more', async () => {
    const api = fakeApi({
      [SEND]: [{ error: 'PHOTO_LIMIT_REACHED', status: 409 }, { data: created() }],
    });
    withPictures();
    renderWithTexts(<SightingFlow />);
    await saw('Perro');
    await press('Estoy aquí');
    await press('Seguir');
    await userEvent.upload(
      screen.getByLabelText(/Hacer o elegir una foto/),
      new File(['x'], 'dog.jpg', { type: 'image/jpeg' }),
    );
    await screen.findByRole('button', { name: 'Quitar la foto' });
    await press('Seguir');
    await press('Enviar el aviso');

    expect(await screen.findByText(/todas las fotos que se pueden/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Reintentar|intentar/i })).toBeNull();
    await press('Enviar sin la foto');

    await heading('Gracias por avisar');
    const [first, second] = api.of(SEND);
    expect((first!.body as FormData).get('photo')).toBeInstanceOf(Blob);
    expect((second!.body as FormData).get('photo')).toBeNull();
  });

  it.each([
    ['Enviar como otro aviso', 2],
    ['No hace falta', 1],
  ])('should not publish twice when it had arrived: %s', async (choice, sent) => {
    const api = fakeApi({
      [SEND]: [{ error: 'IDEMPOTENCY_KEY_REUSED', status: 409 }, { data: created() }],
    });
    renderWithTexts(<SightingFlow />);
    await toContact();
    await press('Enviar el aviso');

    await heading('Ya se había enviado');
    await press(choice);

    await waitFor(() => expect(loadDraft()).toBeNull());
    expect(api.of(SEND)).toHaveLength(sent);
    const keys = new Set(api.of(SEND).map((call) => call.headers.get('idempotency-key')));
    expect(keys.size).toBe(sent);
  });
});

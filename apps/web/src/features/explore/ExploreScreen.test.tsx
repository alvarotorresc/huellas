import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rememberArea, rememberedArea } from '../../geo/remembered';
import { setOnline, withGeolocation } from '../../testing/browser';
import { fakeApi } from '../../testing/fake-api';
import { lostCard, openReport, publicSighting, seenCard, sightingId } from '../../testing/fixtures';
import { router, setQuery } from '../../testing/navigation';
import { renderWithTexts } from '../../testing/render';
import { ExploreScreen, sinceDate } from './ExploreScreen';

vi.mock('../../ui/map/MapView', () => import('../../testing/fake-map'));
vi.mock('next/navigation', () => import('../../testing/navigation'));

const LIST = 'GET /api/v1/public/explore';
const MAP = 'GET /api/v1/public/map';
const point = { lat: 37.38, lng: -6 };
const points = [
  { ...point, type: 'LOST', species: 'DOG', code: 'L-7K2QX' },
  { ...point, type: 'SEEN', species: 'CAT', sightingId },
  {
    ...point,
    type: 'IN_CUSTODY',
    species: 'DOG',
    sightingId: '01890000-0000-7000-8000-000000000044',
  },
];

const api = (routes: Parameters<typeof fakeApi>[0] = {}) =>
  fakeApi({
    [LIST]: { data: [lostCard, seenCard], meta: { nextCursor: null, hasMore: false } },
    [MAP]: { data: points },
    ...routes,
  });

/** The window of a phone: no query about a wide screen matches. */
const onAPhone = () =>
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
const press = (name: RegExp | string) => userEvent.click(screen.getByRole('button', { name }));
const listed = () => screen.findByRole('heading', { name: '2 animales en esta zona' });

beforeEach(() => {
  setQuery('');
  window.history.replaceState(null, '', '/es/explore');
});

afterEach(() => {
  setOnline(true);
  localStorage.clear();
  vi.clearAllMocks();
});

describe('sinceDate', () => {
  it('should count back from today', () => {
    const now = Date.parse('2026-12-23T12:00:00Z');

    expect(sinceDate('any', now)).toBeUndefined();
    expect(sinceDate('week', now)).toBe('2026-12-16');
    expect(sinceDate('month', now)).toBe('2026-11-22');
  });
});

describe('the map and the list', () => {
  it('should open on all of Spain and list what the map shows', async () => {
    const calls = api();
    renderWithTexts(<ExploreScreen />);

    await listed();
    expect(screen.getByRole('group', { name: 'Mapa de animales' }).dataset.focus).toBe('spain');
    expect(screen.getByRole('link', { name: /Toby/ }).getAttribute('href')).toBe('/es/L-7K2QX');
    await waitFor(() => expect(screen.getByRole('button', { name: 'marker Toby' })).toBeTruthy());
    expect(screen.getByRole('button', { name: 'marker Gato visto' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'marker Perro encontrado' })).toBeTruthy();
    expect(calls.of(LIST)[0]!.query.get('radiusKm')).toBe('500');

    await press('move the map');
    await waitFor(() => expect(calls.of(LIST).at(-1)!.query.get('lat')).toBe('37.38'));
    expect(calls.of(MAP).at(-1)!.query.get('bbox')).toBe('-6.03000,37.36000,-5.97000,37.40000');
  });

  it('should leave the map for after the list and its first photos', async () => {
    const decoded = Promise.withResolvers<void>();
    HTMLImageElement.prototype.decode = () => decoded.promise;
    const calls = api();
    renderWithTexts(<ExploreScreen />);
    await listed();
    const map = screen.getByRole('group', { name: 'Mapa de animales' });

    const photo = screen.getByRole('link', { name: /Toby/ }).querySelector('img')!;
    expect(photo.getAttribute('loading')).toBe('eager');
    expect(photo.getAttribute('fetchpriority')).toBe('high');
    expect(map.dataset.hold).toBe('true');
    // Its markers are not asked for while there is no map to put them on.
    expect(calls.of(MAP)).toHaveLength(0);

    decoded.resolve();
    await waitFor(() => expect(map.dataset.hold).toBeUndefined());
    await waitFor(() => expect(calls.of(MAP)).toHaveLength(1));
    Reflect.deleteProperty(HTMLImageElement.prototype, 'decode');
  });

  it('should ask once for what a map of this size will show', async () => {
    onAPhone();
    rememberArea(point);
    // A phone of 390 px, with 771 for the map and the list at half height.
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(390);
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(771);
    const calls = api();
    renderWithTexts(<ExploreScreen />);

    await listed();

    expect(calls.of(LIST).map((call) => call.query.get('radiusKm'))).toEqual(['2.5']);
    vi.restoreAllMocks();
  });

  it('should filter by what in sight and by since when behind a button', async () => {
    onAPhone();
    const calls = api();
    renderWithTexts(<ExploreScreen />);
    await listed();

    await press('Vistos');
    await press('Gatos');
    await press('Filtros: 2 puestos');
    // What each colour means has no room over a map this small.
    expect(screen.getByText('Su familia lo está buscando.')).toBeTruthy();
    await waitFor(() => {
      expect(calls.of(LIST).at(-1)!.query.get('type')).toBe('seen');
      expect(calls.of(LIST).at(-1)!.query.get('species')).toBe('CAT');
    });
    await userEvent.click(screen.getByRole('radio', { name: 'Última semana' }));
    await waitFor(() => expect(calls.of(LIST).at(-1)!.query.get('since')).toBeTruthy());
    await press('Vistos');
    await press('Gatos');
    await waitFor(() => expect(calls.of(LIST).at(-1)!.query.get('type')).toBeNull());
    await press('Quitar los filtros');
    await waitFor(() => expect(calls.of(LIST).at(-1)!.query.get('since')).toBeNull());
    await press(/^Ver: \d|^Ver: [a-záéíóúñ]/);
    expect(screen.queryByRole('dialog')).toBeNull();
    // Whoever uses a keyboard goes on from where they were.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Filtros' }));
  });

  it('should start where it was left, with a choice of distance', async () => {
    onAPhone();
    rememberArea(point);
    const calls = api();
    renderWithTexts(<ExploreScreen />);
    await listed();

    await press('Filtros');
    await userEvent.click(screen.getByRole('radio', { name: '5 km' }));
    await waitFor(() => expect(calls.of(LIST).at(-1)!.query.get('radiusKm')).toBe('5'));
    expect(screen.getByRole('group', { name: 'Mapa de animales' }).dataset.area).toBe('5000');
  });

  it('should go to the place asked for, or to a chosen address', async () => {
    withGeolocation({ lat: 40.4168, lng: -3.7038 });
    api({
      'GET /api/v1/geocoding/suggestions': {
        data: [{ label: 'PLAZA MAYOR, Madrid', areaLabel: 'Madrid', lat: 40.41, lng: -3.7 }],
      },
    });
    renderWithTexts(<ExploreScreen />);

    await press('Mi ubicación');
    await waitFor(() => expect(rememberedArea()).toEqual({ lat: 40.42, lng: -3.7 }));
    await userEvent.type(
      screen.getByLabelText('Ciudad, calle o código de un cartel'),
      'plaza mayor',
    );
    await userEvent.click(await screen.findByRole('button', { name: /PLAZA MAYOR/ }));
    expect(rememberedArea()).toEqual({ lat: 40.41, lng: -3.7, label: 'Madrid' });
  });

  it('should say when the location is refused', async () => {
    withGeolocation('denied');
    api();
    renderWithTexts(<ExploreScreen />);

    await press('Mi ubicación');

    expect(await screen.findByText(/No tenemos permiso/)).toBeTruthy();
  });

  it('should open a report from its code in the same field', async () => {
    api({ 'GET /api/v1/public/codes/L-7K2QX': { data: { kind: 'report', report: openReport } } });
    renderWithTexts(<ExploreScreen />);
    const field = screen.getByLabelText('Ciudad, calle o código de un cartel');

    await userEvent.type(field, 'L-7K2QX');
    await press('Abrir el anuncio L-7K2QX');
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/es/L-7K2QX'));
    router.push.mockClear();
    await userEvent.type(field, '{Enter}');
    await waitFor(() => expect(router.push).toHaveBeenCalled());
  });

  it('should show a sighting without leaving the map', async () => {
    api({ [`GET /api/v1/public/sightings/${sightingId}`]: { data: publicSighting } });
    renderWithTexts(<ExploreScreen />);
    await listed();

    // The card of the list, not the marker of the map.
    await userEvent.click(screen.getByText('Gato visto', { selector: 'span' }));

    expect(await screen.findByText('Iba hacia el puente.')).toBeTruthy();
    expect(window.location.search).toBe(`?sighting=${sightingId}`);
    Object.assign(navigator, { share: undefined, clipboard: { writeText: vi.fn() } });
    await press('Compartir este aviso');
    expect(await screen.findByText('Enlace copiado.')).toBeTruthy();

    await press('Volver a la lista');
    expect(window.location.search).toBe('');
  });

  it('should open the sighting of its address, hiding a hard photo', async () => {
    setQuery(`sighting=${sightingId}&type=seen`);
    const sensitive = {
      ...publicSighting,
      inCustody: true,
      photo: { ...publicSighting.photo!, sensitive: true },
    };
    api({ [`GET /api/v1/public/sightings/${sightingId}`]: { data: sensitive } });
    renderWithTexts(<ExploreScreen />);

    expect(await screen.findByText(/Alguien lo tiene consigo/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ver la foto' })).toBeTruthy();
  });

  it('should say which shelter holds an animal and lead to it', async () => {
    setQuery(`sighting=${sightingId}`);
    const shelter = { id: '5eed0000-0000-4000-8000-000000000071', name: 'Protectora de muestra' };
    api({
      [`GET /api/v1/public/sightings/${sightingId}`]: {
        data: { ...publicSighting, inCustody: true, shelter },
      },
    });
    renderWithTexts(<ExploreScreen />);

    const link = await screen.findByRole('link', { name: shelter.name });
    expect(link.getAttribute('href')).toBe(`/es/shelters/${shelter.id}`);
    expect(screen.queryByText(/Alguien lo tiene consigo/)).toBeNull();
  });

  it.each([
    ['NOT_AVAILABLE', /ya no está disponible/],
    ['BAD_REQUEST', /No hemos podido abrir el aviso/],
  ])('should explain a sighting that cannot be opened: %s', async (error, text) => {
    setQuery('sighting=missing');
    const route = 'GET /api/v1/public/sightings/missing';
    const calls = api({ [route]: [{ error, status: 404 }, { data: publicSighting }] });
    renderWithTexts(<ExploreScreen />);

    expect(await screen.findByText(text)).toBeTruthy();
    if (error !== 'NOT_AVAILABLE') {
      await press('Volver a intentarlo');
      expect(await screen.findByText('Iba hacia el puente.')).toBeTruthy();
      expect(calls.of(route)).toHaveLength(2);
    }
  });

  it('should preview a lost animal from its marker', async () => {
    api({ 'GET /api/v1/public/lost-reports/L-7K2QX': { data: openReport } });
    renderWithTexts(<ExploreScreen />);
    await listed();

    await userEvent.click(await screen.findByRole('button', { name: 'marker Toby' }));

    expect(await screen.findByRole('link', { name: 'Ver su página' })).toBeTruthy();
    await press('open the group');
  });

  it('should preview a report that closed meanwhile', async () => {
    api({
      'GET /api/v1/public/lost-reports/L-7K2QX': {
        data: { code: 'L-7K2QX', state: 'CLOSED_FOUND', name: 'Toby' },
      },
    });
    renderWithTexts(<ExploreScreen />);
    await listed();
    await userEvent.click(await screen.findByRole('button', { name: 'marker Toby' }));

    expect(await screen.findByRole('link', { name: 'Ver su página' })).toBeTruthy();
  });

  it('should page through a long list', async () => {
    const calls = api({
      [LIST]: [
        { data: [lostCard], meta: { nextCursor: 'next', hasMore: true } },
        { data: [seenCard], meta: { nextCursor: null, hasMore: false } },
      ],
    });
    renderWithTexts(<ExploreScreen />);
    await screen.findByRole('heading', { name: 'Más de 1 animales en esta zona' });

    await press('Ver más');

    await listed();
    expect(calls.of(LIST).at(-1)!.query.get('cursor')).toBe('next');
  });

  it('should say when there is nothing', async () => {
    api({ [LIST]: { data: [] }, [MAP]: { error: 'AREA_TOO_LARGE' } });
    renderWithTexts(<ExploreScreen />);

    expect(await screen.findByText(/Mueve o aleja el mapa, o quita algún filtro/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'avisa' }).getAttribute('href')).toBe('/es/sighting');
  });

  it('should offer to try again when the list fails, and say when offline', async () => {
    const calls = api({ [LIST]: [{ error: 'BAD_REQUEST' }, { data: [lostCard] }] });
    renderWithTexts(<ExploreScreen />);

    expect(await screen.findByText('No hemos podido cargar la lista')).toBeTruthy();
    expect(screen.queryByText('Nada en esta zona')).toBeNull();
    setOnline(false);
    expect(await screen.findByText('Sin conexión.')).toBeTruthy();
    await press('Volver a intentarlo');
    await screen.findByRole('link', { name: /Toby/ });
    expect(calls.of(LIST)).toHaveLength(2);
  });

  it('should put the list beside the map on a large screen', async () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    withGeolocation('timeout');
    api();
    renderWithTexts(<ExploreScreen />);

    expect(screen.getByRole('heading', { level: 1, name: 'Mapa de animales' })).toBeTruthy();
    expect(screen.getByText('Alguien lo tiene y busca a su familia.')).toBeTruthy();

    await listed();
    expect(screen.queryByRole('button', { name: /Subir o bajar/ })).toBeNull();
    await press('Mi ubicación');
    expect(await screen.findByText(/No conseguimos saber dónde estás/)).toBeTruthy();
  });
});

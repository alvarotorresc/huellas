import { WARNING_TEXTS } from '@levy/shared';
import type { ExploreCard } from '@levy/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { rememberArea } from '../../geo/remembered';
import { withGeolocation } from '../../testing/browser';
import { fakeApi } from '../../testing/fake-api';
import { lostCard, openReport, seenCard } from '../../testing/fixtures';
import { router } from '../../testing/navigation';
import { renderWithTexts } from '../../testing/render';
import { HomeView } from './HomeView';

vi.mock('../../ui/map/MapView', () => import('../../testing/fake-map'));
vi.mock('next/navigation', () => import('../../testing/navigation'));

const LIST = 'GET /api/v1/public/explore';
const POINTS = 'GET /api/v1/public/map';
const SHELTERS = 'GET /api/v1/public/shelters';
const press = (name: RegExp | string) => userEvent.click(screen.getByRole('button', { name }));
const field = () => screen.getByLabelText('Busca una ciudad o el código de un cartel');
const card = (name: RegExp) => screen.findByRole('link', { name });
const pointOf = ({ location: { lat, lng }, species, ...card }: ExploreCard) =>
  card.type === 'LOST'
    ? { type: card.type, code: card.code, species, lat, lng }
    : { type: card.type, sightingId: card.sightingId, species, lat, lng };

/** A web with a missing dog, a cat that somebody saw and no shelter. */
const routes = (more: Parameters<typeof fakeApi>[0] = {}) => ({
  [LIST]: { data: [lostCard, seenCard] },
  [POINTS]: { data: [pointOf(lostCard), pointOf(seenCard)] },
  [SHELTERS]: { data: [] },
  ...more,
});

afterEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

describe('the front door', () => {
  it('should offer the three things that can have happened, once each', () => {
    fakeApi(routes());
    renderWithTexts(<HomeView />);

    const page = within(screen.getByRole('main'));
    const lead = (name: string) => page.getByRole('link', { name }).getAttribute('href');
    expect(lead('He perdido a mi animal')).toBe('/es/lost');
    expect(lead('He encontrado un animal')).toMatch(/^\/es\/sighting/);
    expect(lead('He visto un animal')).toMatch(/^\/es\/sighting/);
  });

  it('should explain itself with a case that says it is an example', () => {
    fakeApi(routes());
    renderWithTexts(<HomeView />);

    expect(screen.getByText('La gente avisa a su familia')).toBeTruthy();
    expect(screen.getByText('Ejemplo')).toBeTruthy();
    expect(screen.getByText('Caso de ejemplo')).toBeTruthy();
    expect(screen.getByText(WARNING_TEXTS.es.SCAM_WARNING, { selector: 'main *' })).toBeTruthy();
  });

  it('should show the whole country, and ask nothing of the device until it is told to', async () => {
    const locate = withGeolocation({ lat: 37.3839, lng: -6.0025 });
    const api = fakeApi(routes());
    renderWithTexts(<HomeView />);

    expect(screen.getByText(/Para ver qué hay cerca/)).toBeTruthy();
    expect(await card(/^PerdidoToby/)).toBeTruthy();
    expect(locate).not.toHaveBeenCalled();
    expect(api.of(LIST)[0]!.query.get('radiusKm')).toBe('500');

    await press('Usar mi ubicación');

    await waitFor(() => expect(api.of(LIST).at(-1)!.query.get('lat')).toBe('37.38'));
    expect(screen.getByRole('heading', { name: 'Cerca de ti' })).toBeTruthy();
    expect((await card(/Gato visto/)).getAttribute('href')).toContain('/es/explore?sighting=');

    await press('Volver a toda España');
    expect(screen.getByText(/Para ver qué hay cerca/)).toBeTruthy();
  });

  it('should take a written place instead', async () => {
    fakeApi(
      routes({
        'GET /api/v1/geocoding/suggestions': {
          data: [{ label: 'TRIANA, Sevilla', areaLabel: 'Sevilla', lat: 37.38, lng: -6 }],
        },
        [LIST]: { data: [] },
      }),
    );
    renderWithTexts(<HomeView />);

    expect(await screen.findByText(/Todavía no hay ningún animal publicado/)).toBeTruthy();
    await userEvent.type(field(), 'triana');
    await userEvent.click(await screen.findByRole('button', { name: /TRIANA/ }));

    expect(await screen.findByText(/No hay animales perdidos ni vistos en 10 km/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Cerca de Sevilla' })).toBeTruthy();
  });

  it('should not say that there is nobody when the map has somebody', async () => {
    fakeApi(routes({ [LIST]: { data: [] } }));
    renderWithTexts(<HomeView />);

    expect(await screen.findByText(/Los tienes en el mapa/)).toBeTruthy();
    expect(screen.queryByText(/Todavía no hay ningún animal/)).toBeNull();
  });

  it('should take a postcode for a place, and not for the code of a poster', async () => {
    fakeApi(
      routes({
        'GET /api/v1/geocoding/suggestions': {
          data: [{ label: '28933 Móstoles', areaLabel: 'Móstoles', lat: 40.3, lng: -3.9 }],
        },
      }),
    );
    renderWithTexts(<HomeView />);

    await userEvent.type(field(), '28933');

    expect(await screen.findByRole('button', { name: /Móstoles/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Abrir el anuncio/ })).toBeNull();
  });

  it('should try again after a failure', async () => {
    rememberArea({ lat: 37.38, lng: -6 });
    fakeApi(routes({ [LIST]: [{ error: 'BAD_REQUEST' }, { data: [lostCard] }] }));
    renderWithTexts(<HomeView />);

    expect(await screen.findByText('No hemos podido cargar los animales')).toBeTruthy();
    await press('Volver a intentarlo');

    expect(await card(/^PerdidoToby/)).toBeTruthy();
  });

  it('should show the same on the map', async () => {
    fakeApi(routes());
    renderWithTexts(<HomeView />);

    await userEvent.click(await screen.findByRole('button', { name: 'marker Toby' }));
    expect(
      screen.getByRole('group', { name: 'Mapa de animales perdidos, encontrados y vistos' }),
    ).toBeTruthy();
    expect(router.push).toHaveBeenCalledWith('/es/L-7K2QX');
    await press('marker Gato visto');
    expect(router.push).toHaveBeenLastCalledWith(expect.stringContaining('?sighting='));
  });

  it('should leave out the kinds that are taken off, in the list and on the map', async () => {
    const api = fakeApi(routes());
    renderWithTexts(<HomeView />);
    expect(await screen.findByRole('checkbox', { name: /^Perdidos \(1\)/ })).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: /^Encontrados \(0\)/ })).toBeTruthy();

    await userEvent.click(screen.getByRole('checkbox', { name: /^Perdidos/ }));
    expect(screen.queryByRole('link', { name: /^PerdidoToby/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'marker Toby' })).toBeNull();
    expect(await card(/Gato visto/)).toBeTruthy();

    // With one kind left, the list is asked for that one alone.
    await userEvent.click(screen.getByRole('checkbox', { name: /^Encontrados/ }));
    await waitFor(() => expect(api.of(LIST).at(-1)!.query.get('type')).toBe('seen'));

    await userEvent.click(screen.getByRole('checkbox', { name: /^Vistos/ }));
    expect(await screen.findByText('No hay ninguno de los que has marcado.')).toBeTruthy();
  });

  it('should open a report from the code of a poster', async () => {
    fakeApi(
      routes({
        'GET /api/v1/public/codes/L-7K2QX': { data: { kind: 'report', report: openReport } },
      }),
    );
    renderWithTexts(<HomeView />);

    await userEvent.type(field(), '7k2qx');
    await press('Abrir el anuncio L-7K2QX');

    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/es/L-7K2QX'));
  });

  it.each([
    ['L-nope', undefined, /no tiene la forma/],
    ['L-22222', { error: 'NOT_AVAILABLE', status: 404 }, /No hay ningún anuncio/],
    ['L-22222', { error: 'BAD_REQUEST' }, /La petición no es correcta/],
  ])('should explain the code %s that leads nowhere', async (code, reply, text) => {
    fakeApi(routes(reply ? { 'GET /api/v1/public/codes/L-22222': reply } : {}));
    renderWithTexts(<HomeView />);

    await userEvent.type(field(), `${code}{Enter}`);

    expect(await screen.findByText(text)).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('should open the animal behind an adoption code', async () => {
    const animal = {
      code: 'L-22222',
      status: 'ADOPTION_AVAILABLE',
      name: 'Luna',
      species: 'DOG',
      colors: [],
      breedKey: null,
      size: null,
      sex: null,
      coatLength: null,
      collar: null,
      collarColor: null,
      marks: [],
      marksNote: null,
      approxAgeMonths: null,
      neutered: null,
      temperament: null,
      adoptionRequirements: null,
      chipLast4: null,
      photos: [],
    };
    fakeApi(
      routes({
        'GET /api/v1/public/codes/L-22222': {
          data: {
            kind: 'adoption',
            animal,
            shelter: { id: '01890000-0000-7000-8000-000000000081', name: 'Protectora de muestra' },
          },
        },
      }),
    );
    renderWithTexts(<HomeView />);

    await userEvent.type(field(), 'L-22222{Enter}');

    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/es/shelters?animal=L-22222'));
  });
});

describe('the shelters on the front door', () => {
  const shelter = {
    id: '01890000-0000-7000-8000-000000000081',
    name: 'Protectora de muestra',
    kind: 'RESCUE',
    address: 'Calle de Muestra, Sevilla',
    location: { lat: 37.39, lng: -6.01 },
    openingHours: null,
    publicPhone: null,
    publicEmail: 'hola@example.test',
    description: null,
    verified: true,
  };
  const summary = { ...shelter, photo: null, adoptionCount: 1, waitingCount: 0 };
  const luna = {
    code: 'L-22222',
    status: 'ADOPTION_AVAILABLE',
    name: 'Luna',
    species: 'DOG',
    colors: ['WHITE'],
    breedKey: null,
    size: 'MEDIUM',
    sex: 'FEMALE',
    coatLength: null,
    collar: null,
    collarColor: null,
    marks: [],
    marksNote: null,
    approxAgeMonths: 30,
    neutered: null,
    temperament: null,
    adoptionRequirements: null,
    chipLast4: null,
    photos: [],
  };
  const one = { [SHELTERS]: { data: [{ ...summary, distanceBand: '1_3' }] } };
  const profile = { ...shelter, needs: [] };
  const ADOPTIONS = 'GET /api/v1/public/animals';
  const page = `${SHELTERS}/${shelter.id}`;

  it('should show the nearest one with its animals', async () => {
    fakeApi(
      routes({ ...one, [page]: { data: { shelter: profile, sightings: [], animals: [luna] } } }),
    );
    renderWithTexts(<HomeView />);

    const link = await card(/Protectora de muestra.*Protectora verificada.*1 en adopción/);
    expect(link.getAttribute('href')).toBe(`/es/shelters/${shelter.id}`);
    expect(screen.getByRole('link', { name: /^Luna.*2 años/ }).getAttribute('href')).toBe(
      '/es/shelters?animal=L-22222',
    );
  });

  it('should start with one that has animals while nobody said where they are', async () => {
    const empty = { ...summary, id: '01890000-0000-7000-8000-000000000084', adoptionCount: 0 };
    const listed = [empty, summary].map((each) => ({ ...each, distanceBand: 'GT_10' }));
    fakeApi(
      routes({
        [SHELTERS]: { data: listed },
        [page]: { data: { shelter: profile, sightings: [], animals: [luna] } },
      }),
    );
    renderWithTexts(<HomeView />);

    expect(await screen.findByRole('link', { name: /^Luna/ })).toBeTruthy();
  });

  it('should show those of other shelters while it offers none', async () => {
    const adopted = { ...luna, code: 'L-33333', name: 'Kira', status: 'ADOPTED' };
    const other = { id: '01890000-0000-7000-8000-000000000083', name: 'Casa Gata' };
    const listed = ['Pepa', 'Simba', 'Toby', 'Nala', 'Bruno'].map((name, index) => ({
      code: `L-5555${String(index)}`,
      status: 'ADOPTION_AVAILABLE',
      name,
      species: 'CAT',
      colors: [],
      breedKey: null,
      size: null,
      sex: null,
      approxAgeMonths: null,
      photo: null,
      shelter: other,
    }));
    fakeApi(
      routes({
        ...one,
        [page]: { data: { shelter: profile, sightings: [], animals: [adopted] } },
        [ADOPTIONS]: { data: listed },
      }),
    );
    renderWithTexts(<HomeView />);

    const pepa = await screen.findByRole('link', { name: /^Pepa.*Casa Gata/ });
    expect(pepa.getAttribute('href')).toBe(`/es/shelters/${other.id}#animal-L-55550`);
    expect(screen.getByText(/en otras protectoras/)).toBeTruthy();
    // Four of them, and nobody who already has a home.
    expect(screen.getByRole('link', { name: /^Nala/ })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /^Bruno/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /^Kira/ })).toBeNull();
    expect(screen.getByText('Ahora no tiene animales publicados')).toBeTruthy();
  });

  it('should fill up to four with those of other shelters, each with the name of its own', async () => {
    const waiting = (name: string, by: { id: string; name: string }) => ({
      code: `L-${name.toUpperCase()}`,
      status: 'ADOPTION_AVAILABLE',
      name,
      species: 'CAT',
      colors: [],
      breedKey: null,
      size: null,
      sex: null,
      approxAgeMonths: null,
      photo: null,
      shelter: by,
    });
    const other = { id: '01890000-0000-7000-8000-000000000083', name: 'Casa Gata' };
    fakeApi(
      routes({
        ...one,
        [page]: { data: { shelter: profile, sightings: [], animals: [luna] } },
        [ADOPTIONS]: {
          data: [
            waiting('Luna', { id: shelter.id, name: shelter.name }),
            ...['Pepa', 'Simba', 'Nala', 'Bruno'].map((name) => waiting(name, other)),
          ],
        },
      }),
    );
    renderWithTexts(<HomeView />);

    expect(await screen.findByRole('link', { name: /^Pepa.*Casa Gata/ })).toBeTruthy();
    expect(screen.getAllByRole('link', { name: /^Luna.*Protectora de muestra/ })).toHaveLength(1);
    expect(screen.getByRole('link', { name: /^Nala/ })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /^Bruno/ })).toBeNull();
    expect(screen.queryByText(/en otras protectoras/)).toBeNull();
  });

  it('should not repeat in the shelter the photo of the animal next to it', async () => {
    const photo = (id: string) => ({
      id: `01890000-0000-7000-8000-0000000000${id}`,
      urls: { thumb: `/${id}/thumb`, medium: `/${id}/medium`, full: `/${id}/full` },
      width: 800,
      height: 600,
      focal: { x: 0.5, y: 0.5 },
      sensitive: false,
    });
    const animals = [{ ...luna, photos: [photo('91'), photo('92')] }];
    fakeApi(
      routes({
        ...one,
        [page]: { data: { shelter: profile, sightings: [], animals } },
        [ADOPTIONS]: { data: [] },
      }),
    );
    renderWithTexts(<HomeView />);

    const source = (link: HTMLElement) => link.querySelector('img')!.getAttribute('src');
    expect(source(await card(/Protectora de muestra.*1 en adopción/))).toMatch(/\/92\/medium$/);
    expect(source(screen.getByRole('link', { name: /^Luna/ }))).toMatch(/\/91\/medium$/);
  });

  it('should say so when nobody is in adoption anywhere', async () => {
    fakeApi(
      routes({
        ...one,
        [page]: { data: { shelter: profile, sightings: [], animals: [] } },
        [ADOPTIONS]: { data: [] },
      }),
    );
    renderWithTexts(<HomeView />);

    expect(await screen.findByText(/no tiene animales en adopción/)).toBeTruthy();
    expect(screen.getByText('Ahora no tiene animales publicados')).toBeTruthy();
  });

  it('should make nobody up while there is none, and say what will be there', async () => {
    fakeApi(routes());
    renderWithTexts(<HomeView />);

    expect(await screen.findByText(/Todavía no hay protectoras publicadas/)).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Cómo se apunta una protectora' }).getAttribute('href'),
    ).toBe('/es/help/shelters');
  });

  it('should not say that there is none when it could not ask', async () => {
    fakeApi(routes({ [SHELTERS]: [{ error: 'BAD_REQUEST' }, { data: [] }] }));
    renderWithTexts(<HomeView />);

    expect(await screen.findByText('No hemos podido cargar las protectoras')).toBeTruthy();
    expect(screen.queryByText(/Todavía no hay protectoras publicadas/)).toBeNull();
    await press('Volver a intentarlo');

    expect(await screen.findByText(/Todavía no hay protectoras publicadas/)).toBeTruthy();
  });
});

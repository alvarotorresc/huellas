import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rememberArea } from '../../geo/remembered';
import { fakeApi } from '../../testing/fake-api';
import { photo, publicSighting } from '../../testing/fixtures';
import { router, setQuery } from '../../testing/navigation';
import { renderWithTexts } from '../../testing/render';
import { SheltersPage } from './SheltersPage';

vi.mock('../../ui/map/MapView', () => import('../../testing/fake-map'));
vi.mock('next/navigation', () => import('../../testing/navigation'));
vi.mock('../../api/captcha', () => ({
  captchaSource: () => ({ prepare: () => undefined, take: () => Promise.resolve('solved') }),
}));

const SHELTER = '01890000-0000-7000-8000-000000000081';
const shelter = {
  id: SHELTER,
  name: 'Protectora de muestra',
  kind: 'RESCUE' as const,
  address: 'Calle de Muestra, Sevilla',
  location: { lat: 37.4, lng: -6 },
  openingHours: 'De 10:00 a 14:00',
  publicPhone: '+34600000000',
  publicEmail: 'hola@example.test',
  description: 'Recogemos perros y gatos.',
  needs: [] as { title: string; detail: string }[],
  verified: true as const,
};
/** As the directory lists it. */
const summary = {
  id: SHELTER,
  name: shelter.name,
  kind: shelter.kind,
  address: shelter.address,
  location: shelter.location,
  openingHours: shelter.openingHours,
  publicPhone: shelter.publicPhone,
  publicEmail: shelter.publicEmail,
  description: shelter.description,
  verified: true as const,
  photo: null,
  adoptionCount: 0,
  waitingCount: 0,
};
const pinOf = ({ id, name, location }: Pick<typeof summary, 'id' | 'name' | 'location'>) => ({
  id,
  name,
  location,
});
const luna = {
  code: 'L-22222',
  status: 'ADOPTION_AVAILABLE' as const,
  name: 'Luna',
  species: 'DOG' as const,
  colors: ['BROWN' as const],
  breedKey: 'mixed',
  size: 'MEDIUM' as const,
  sex: 'FEMALE' as const,
  coatLength: null,
  collar: null,
  collarColor: null,
  marks: [],
  marksNote: null,
  approxAgeMonths: 36,
  neutered: true,
  temperament: 'Convive con gatos.',
  adoptionRequirements: 'Paseos largos.',
  chipLast4: '0007',
  photos: [photo],
};

const listed = {
  code: luna.code,
  status: luna.status,
  name: luna.name,
  species: luna.species,
  colors: luna.colors,
  breedKey: luna.breedKey,
  size: luna.size,
  sex: luna.sex,
  approxAgeMonths: luna.approxAgeMonths,
  photo,
  shelter: { id: SHELTER, name: shelter.name },
};

const PINS = 'GET /api/v1/public/shelters/pins';
const ADOPTIONS = 'GET /api/v1/public/animals';
const INTEREST = 'POST /api/v1/public/animals/L-22222/interests';
const PAGE = `GET /api/v1/public/shelters/${SHELTER}`;
const routes = (extra: Parameters<typeof fakeApi>[0] = {}) => ({
  'GET /api/v1/public/shelters': {
    data: [{ ...summary, distanceBand: '1_3' }],
    meta: { nextCursor: null, hasMore: false },
  },
  [PINS]: { data: [pinOf(summary)] },
  [ADOPTIONS]: { data: [listed], meta: { nextCursor: null, hasMore: false } },
  [PAGE]: {
    data: {
      shelter,
      sightings: [publicSighting],
      animals: [luna, { ...luna, code: 'L-33333', name: 'Kira', status: 'ADOPTED' }],
    },
  },
  [INTEREST]: { status: 202, data: {} },
  ...extra,
});
const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));

beforeEach(() => setQuery(''));
afterEach(() => {
  localStorage.clear();
  window.location.hash = '';
});

describe('the directory of shelters', () => {
  const LIST = 'GET /api/v1/public/shelters';
  const hogar = {
    ...summary,
    id: '01890000-0000-7000-8000-000000000082',
    name: 'Hogar Ángel',
    kind: 'SANCTUARY' as const,
    distanceBand: 'GT_10' as const,
  };
  const first = { ...summary, distanceBand: 'GT_10' as const };
  const both = { [PINS]: { data: [pinOf(summary), pinOf(hogar)] } };

  it('should list them a page at a time, with all of them on the map', async () => {
    const api = fakeApi(
      routes({
        ...both,
        [LIST]: ({ query }) =>
          query.get('cursor')
            ? { data: [hogar], meta: { nextCursor: null, hasMore: false } }
            : { data: [first], meta: { nextCursor: 'next', hasMore: true } },
      }),
    );
    renderWithTexts(<SheltersPage />);

    const card = await screen.findByRole('link', { name: /^Protectora de muestra/ });
    expect(card.getAttribute('href')).toBe(`/es/shelters/${SHELTER}`);
    expect(screen.getByText('2 protectoras')).toBeTruthy();
    expect(screen.getByText('Protectora verificada')).toBeTruthy();
    // Nobody has said where they are, so there is nothing to be far from.
    expect(card.textContent).not.toContain('km');
    expect(screen.getByText('Tu ubicación solo se usa si la pides.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /^Hogar Ángel/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'marker Hogar Ángel' })).toBeTruthy();

    await press('Ver más protectoras');

    expect(await screen.findByRole('link', { name: /^Hogar Ángel/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: /^Protectora de muestra/ })).toBeTruthy();
    expect(screen.getByText('Refugio verificado')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ver más protectoras' })).toBeNull();
    expect(api.of(LIST).map(({ query }) => query.get('cursor'))).toEqual([null, 'next']);
    await press('marker Hogar Ángel');
    expect(router.push).toHaveBeenCalledWith(`/es/shelters/${hogar.id}`);
  });

  it('should say on each how many animals it has, with a photo or somebody of the pack', async () => {
    const full = { ...first, photo, adoptionCount: 3, waitingCount: 1 };
    fakeApi(routes({ ...both, [LIST]: { data: [full, { ...hogar, adoptionCount: 0 }] } }));
    renderWithTexts(<SheltersPage />);

    const card = await screen.findByRole('link', { name: /^Protectora de muestra/ });
    expect(card.textContent).toContain('3 en adopción y 1 esperando a su familia');
    expect(card.querySelector('img')).not.toBeNull();
    const bare = screen.getByRole('link', { name: /^Hogar Ángel/ });
    expect(bare.textContent).toContain('Nadie en adopción ahora');
    expect(bare.querySelector('[data-pack]')).not.toBeNull();
  });

  it('should put the nearest first once there is a place, and go back to all', async () => {
    const api = fakeApi(routes());
    rememberArea({ lat: 37.38, lng: -6, label: 'Sevilla' });
    renderWithTexts(<SheltersPage />);

    const card = await screen.findByRole('link', { name: /^Protectora de muestra/ });
    expect(card.textContent).toContain('1 y 3');
    expect(screen.getByText(/las más cercanas a Sevilla/)).toBeTruthy();
    expect(api.of(LIST)[0]!.query.get('lat')).toBe('37.3800');

    await press('Ver toda España');
    await waitFor(() => expect(api.of(LIST).at(-1)!.query.get('lat')).toBe('40.1000'));
  });

  it('should look for a name or a place among all of them while it is written', async () => {
    const matching = <Item extends { name: string }>(items: Item[], text: string | null) =>
      items.filter(({ name }) => !text || (text === 'angel' && name === 'Hogar Ángel'));
    const api = fakeApi(
      routes({
        [LIST]: ({ query }) => ({ data: matching([first, hogar], query.get('q')) }),
        [PINS]: ({ query }) => ({
          data: matching([pinOf(summary), pinOf(hogar)], query.get('q')),
        }),
        'GET /api/v1/geocoding/suggestions': { data: [] },
      }),
    );
    renderWithTexts(<SheltersPage />);
    await screen.findByText('2 protectoras');
    const field = screen.getByLabelText('Busca por ciudad o por nombre');

    await userEvent.type(field, 'angel');
    expect(await screen.findByText(/en su nombre o su dirección/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /^Hogar Ángel/ })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /^Protectora de muestra/ })).toBeNull();
    // Once stopped, not letter by letter.
    expect(api.of(LIST).map(({ query }) => query.get('q'))).toEqual([null, 'angel']);

    await userEvent.type(field, 'x');
    expect(await screen.findByText(/Ninguna tiene «angelx»/)).toBeTruthy();
  });

  it('should say when there is none yet', async () => {
    fakeApi(routes({ [LIST]: { data: [] }, [PINS]: { data: [] } }));
    renderWithTexts(<SheltersPage />);

    expect(await screen.findByText('Todavía no hay ninguna protectora')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Apuntar mi protectora' }).getAttribute('href')).toBe(
      '/es/panel',
    );
  });

  it('should offer to try again', async () => {
    fakeApi(routes({ [LIST]: [{ error: 'BAD_REQUEST' }, { data: [hogar] }] }));
    renderWithTexts(<SheltersPage />);
    expect(await screen.findByText('No hemos podido buscar protectoras')).toBeTruthy();

    await press('Volver a intentarlo');

    expect(await screen.findByRole('link', { name: /^Hogar Ángel/ })).toBeTruthy();
  });
});

describe('the animals in adoption of all of Spain', () => {
  const simba = {
    ...listed,
    code: 'L-44444',
    name: 'Simba',
    species: 'CAT' as const,
    status: 'ADOPTION_RESERVED' as const,
    photo: null,
  };

  it('should lead each one to its shelter, and be filtered by kind', async () => {
    const api = fakeApi(
      routes({
        [ADOPTIONS]: ({ query }) => ({
          data: query.get('species') === 'CAT' ? [simba] : [listed, simba],
        }),
      }),
    );
    renderWithTexts(<SheltersPage />);

    const tile = await screen.findByRole('link', { name: /^Luna/ });
    expect(tile.getAttribute('href')).toBe(`/es/shelters/${SHELTER}#animal-L-22222`);
    expect(tile.textContent).toContain('3 años');
    expect(tile.textContent).toContain(shelter.name);
    expect(screen.getByRole('link', { name: /^Simba/ }).textContent).toContain('Reservado');

    await userEvent.click(screen.getByRole('radio', { name: 'Gatos' }));

    await waitFor(() => expect(screen.queryByRole('link', { name: /^Luna/ })).toBeNull());
    expect(screen.getByRole('link', { name: /^Simba/ })).toBeTruthy();
    expect(api.of(ADOPTIONS).map(({ query }) => query.get('species'))).toEqual([null, 'CAT']);
  });

  it('should bring more when asked, and say when that fails', async () => {
    fakeApi(
      routes({
        [ADOPTIONS]: [
          { data: [listed], meta: { nextCursor: 'next', hasMore: true } },
          { error: 'INTERNAL_ERROR', status: 500 },
          { data: [simba], meta: { nextCursor: null, hasMore: false } },
        ],
      }),
    );
    renderWithTexts(<SheltersPage />);
    await screen.findByRole('link', { name: /^Luna/ });

    await press('Ver más animales');
    expect(await screen.findByRole('alert')).toBeTruthy();
    await press('Ver más animales');

    expect(await screen.findByRole('link', { name: /^Simba/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: /^Luna/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ver más animales' })).toBeNull();
  });

  it('should say when nobody waits, and offer to try again after a failure', async () => {
    fakeApi(routes({ [ADOPTIONS]: [{ error: 'BAD_REQUEST' }, { data: [] }] }));
    renderWithTexts(<SheltersPage />);
    await screen.findByText('No hemos podido cargar los animales en adopción');

    await press('Volver a intentarlo');

    expect(await screen.findByText('Ahora mismo no hay ningún animal en adopción.')).toBeTruthy();
  });

  it('should be reached from the foot of the page', async () => {
    window.location.hash = 'adoption';
    fakeApi(routes());
    renderWithTexts(<SheltersPage />);

    const title = await screen.findByRole('heading', { name: 'Animales en adopción' });
    await waitFor(() => expect(document.activeElement).toBe(title));
    expect(screen.getByRole('link', { name: 'Animales en adopción' }).getAttribute('href')).toBe(
      '/es/shelters#adoption',
    );
  });
});

describe('the page of a shelter', () => {
  beforeEach(() => setQuery(`id=${SHELTER}`));

  it('should show how to reach it, its animals and those waiting', async () => {
    fakeApi(routes());
    renderWithTexts(<SheltersPage />);

    expect(await screen.findByRole('heading', { name: 'Protectora de muestra' })).toBeTruthy();
    expect(screen.getByRole('link', { name: '600 000 000' }).getAttribute('href')).toBe(
      'tel:+34600000000',
    );
    const card = screen.getByRole('article', { name: 'Luna' });
    expect(card.textContent).toContain('3 años. Esterilizada');
    expect(card.textContent).toContain('Paseos largos.');
    const adopted = screen.getByRole('article', { name: 'Kira' });
    expect(within(adopted).queryByRole('button', { name: /Me interesa/ })).toBeNull();
    expect(screen.getByText('Aquí no se vende ningún animal.')).toBeTruthy();
    // An animal in adoption is not theirs, and a shelter may ask for its costs.
    expect(screen.getByText(/puede pedirte una aportación para cubrir gastos/)).toBeTruthy();
    const main = within(screen.getByRole('main'));
    expect(main.queryByText(/Recuperar a tu animal es gratis/)).toBeNull();
    expect(screen.getByText('hola@example.test')).toBeTruthy();
    // Only those who can be adopted, and the one that waits, are on the cover.
    expect(screen.getByRole('img', { name: 'Luna, en Protectora de muestra' })).toBeTruthy();
    expect(screen.queryByRole('img', { name: 'Kira, en Protectora de muestra' })).toBeNull();
  });

  it('should say what it needs, in its own order, and lead there', async () => {
    const needs = [
      { title: 'Mantas', detail: 'En invierno se gastan.' },
      { title: 'Paseantes', detail: 'Los sábados.' },
    ];
    fakeApi(
      routes({
        [PAGE]: { data: { shelter: { ...shelter, needs }, sightings: [], animals: [luna] } },
      }),
    );
    renderWithTexts(<SheltersPage />);

    const part = await screen.findByRole('region', { name: 'Qué necesitan' });
    expect(
      within(part)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['MantasEn invierno se gastan.', 'PaseantesLos sábados.']);
    expect(part.textContent).toContain('Llama antes de ir');
    const page = within(screen.getByRole('main'));
    expect(page.getByRole('link', { name: 'Cómo ayudar' }).getAttribute('href')).toBe('#help');
    expect(screen.getByRole('link', { name: 'Ver quién busca casa' })).toBeTruthy();
  });

  it('should go to the animal the address names', async () => {
    window.location.hash = 'animal-L-22222';
    fakeApi(routes());
    renderWithTexts(<SheltersPage />);

    const name = await screen.findByRole('heading', { name: 'Luna' });
    await waitFor(() => expect(document.activeElement).toBe(name));
  });

  it('should tell dogs from cats when it has both', async () => {
    const animals = [luna, { ...luna, code: 'L-44444', name: 'Simba', species: 'CAT' as const }];
    fakeApi(routes({ [PAGE]: { data: { shelter, sightings: [], animals } } }));
    renderWithTexts(<SheltersPage />);

    await userEvent.click(await screen.findByRole('radio', { name: 'Gatos (1)' }));

    expect(screen.getByRole('article', { name: 'Simba' })).toBeTruthy();
    expect(screen.queryByRole('article', { name: 'Luna' })).toBeNull();
  });

  it('should have somebody of the pack where there is no photo to show', async () => {
    const bare = { ...shelter, description: null, openingHours: null, publicPhone: null };
    fakeApi(routes({ [PAGE]: { data: { shelter: bare, sightings: [], animals: [] } } }));
    const { container } = renderWithTexts(<SheltersPage />);

    expect(await screen.findByText(/No ha puesto horario/)).toBeTruthy();
    expect(screen.getByText(/no tiene a nadie en adopción/)).toBeTruthy();
    expect(container.querySelector('header [data-pack]')).not.toBeNull();
    // With nothing written down to ask for, it says to ask.
    expect(screen.getByRole('region', { name: 'Cómo ayudar' }).textContent).toContain(
      'Pregunta qué hace falta',
    );
    expect(screen.queryByRole('link', { name: 'Ver quién busca casa' })).toBeNull();
  });

  it('should send an interest once, with the proof of work', async () => {
    const api = fakeApi(routes());
    renderWithTexts(<SheltersPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Me interesa Luna' }));

    await press('Enviar');
    expect(screen.getByText('Pon tu nombre.')).toBeTruthy();
    expect(api.of(INTEREST)).toHaveLength(0);
    await userEvent.type(screen.getByLabelText('Tu nombre'), 'Carmen');
    await userEvent.type(screen.getByLabelText('Tu correo'), 'carmen@example.test');
    await userEvent.type(screen.getByLabelText('Teléfono (opcional)'), '600000000');
    await press('Enviar');

    expect(await screen.findByText(/La protectora te escribirá sobre Luna/)).toBeTruthy();
    expect(api.of(INTEREST)[0]!.body).toEqual({
      name: 'Carmen',
      email: 'carmen@example.test',
      phone: '+34600000000',
      captcha: 'solved',
    });
    expect(api.of(INTEREST)[0]!.headers.get('Idempotency-Key')).toBeTruthy();
  });

  it('should keep what was written when it fails', async () => {
    fakeApi(routes({ [INTEREST]: { error: 'ADOPTION_CLOSED', status: 409 } }));
    renderWithTexts(<SheltersPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Me interesa Luna' }));

    await userEvent.type(screen.getByLabelText('Tu nombre'), 'Carmen');
    await userEvent.type(screen.getByLabelText('Tu correo'), 'carmen@example.test');
    await press('Enviar');

    expect(
      await screen.findByText('Este animal ya no admite solicitudes de adopción.'),
    ).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Tu nombre').value).toBe('Carmen');
  });

  it('should say when the page is gone', async () => {
    fakeApi(routes({ [PAGE]: { error: 'NOT_AVAILABLE', status: 404 } }));
    renderWithTexts(<SheltersPage />);

    expect(await screen.findByText('Esta ficha no está disponible')).toBeTruthy();
  });
});

describe('an animal reached by its adoption code', () => {
  it('should show it and take an interest', async () => {
    setQuery('animal=L-22222');
    const api = fakeApi({
      ...routes(),
      'GET /api/v1/public/codes/L-22222': {
        data: {
          kind: 'adoption',
          animal: { ...luna, status: 'ADOPTION_RESERVED' },
          shelter: { id: SHELTER, name: 'Protectora de muestra' },
        },
      },
    });
    renderWithTexts(<SheltersPage />);

    await userEvent.click(
      await screen.findByRole('button', { name: 'Apuntarme en lista de espera' }),
    );
    expect(screen.getByText(/Está reservado/)).toBeTruthy();
    await waitFor(() => expect(api.of('GET /api/v1/public/codes/L-22222')).toHaveLength(1));
    expect(
      screen
        .getByRole('link', { name: 'En adopción en Protectora de muestra' })
        .getAttribute('href'),
    ).toBe(`/es/shelters/${SHELTER}`);
  });
});

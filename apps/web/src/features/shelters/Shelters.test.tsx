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
  verified: true as const,
};
const luna = {
  code: 'H-22222',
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

const INTEREST = 'POST /api/v1/public/animals/H-22222/interests';
const PAGE = `GET /api/v1/public/shelters/${SHELTER}`;
const routes = (extra: Parameters<typeof fakeApi>[0] = {}) => ({
  'GET /api/v1/public/shelters': {
    data: [{ ...shelter, distanceBand: '1_3' }],
    meta: { nextCursor: null, hasMore: false },
  },
  [PAGE]: {
    data: {
      shelter,
      sightings: [publicSighting],
      animals: [luna, { ...luna, code: 'H-33333', name: 'Kira', status: 'ADOPTED' }],
    },
  },
  [INTEREST]: { status: 202, data: {} },
  ...extra,
});
const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));

beforeEach(() => setQuery(''));
afterEach(() => localStorage.clear());

describe('the directory of shelters', () => {
  const LIST = 'GET /api/v1/public/shelters';
  const hogar = {
    ...shelter,
    id: '01890000-0000-7000-8000-000000000082',
    name: 'Hogar Ángel',
    kind: 'SANCTUARY' as const,
    distanceBand: 'GT_10' as const,
  };

  it('should list every shelter of Spain, and read all of the pages', async () => {
    const api = fakeApi(
      routes({
        [LIST]: ({ query }) =>
          query.get('cursor')
            ? { data: [hogar], meta: { nextCursor: null, hasMore: false } }
            : {
                data: [{ ...shelter, distanceBand: 'GT_10' }],
                meta: { nextCursor: 'next', hasMore: true },
              },
      }),
    );
    renderWithTexts(<SheltersPage />);

    const card = await screen.findByRole('link', { name: /Protectora de muestra/ });
    expect(card.getAttribute('href')).toBe(`/es/shelters/${SHELTER}`);
    expect(screen.getByText('2 protectoras')).toBeTruthy();
    expect(screen.getByText('Refugio verificado')).toBeTruthy();
    // Nobody has said where they are, so there is nothing to be far from.
    expect(card.textContent).not.toContain('km');
    expect(api.of(LIST)).toHaveLength(2);
    expect(screen.getByText('Tu ubicación solo se usa si la pides.')).toBeTruthy();
    await press('marker Hogar Ángel');
    expect(router.push).toHaveBeenCalledWith(`/es/shelters/${hogar.id}`);
  });

  it('should put the nearest first once there is a place, and go back to all', async () => {
    const api = fakeApi(routes());
    rememberArea({ lat: 37.38, lng: -6, label: 'Sevilla' });
    renderWithTexts(<SheltersPage />);

    const card = await screen.findByRole('link', { name: /Protectora de muestra/ });
    expect(card.textContent).toContain('1 y 3');
    expect(screen.getByText(/las más cercanas a Sevilla/)).toBeTruthy();
    expect(api.of(LIST)[0]!.query.get('lat')).toBe('37.3800');

    await press('Ver toda España');
    await waitFor(() => expect(api.of(LIST).at(-1)!.query.get('lat')).toBe('40.1000'));
  });

  it('should look for a name while it is written, whatever the accents', async () => {
    fakeApi(
      routes({
        [LIST]: { data: [{ ...shelter, distanceBand: 'GT_10' }, hogar] },
        'GET /api/v1/geocoding/suggestions': { data: [] },
      }),
    );
    renderWithTexts(<SheltersPage />);
    await screen.findByText('2 protectoras');
    const field = screen.getByLabelText('Busca por ciudad o por nombre');

    await userEvent.type(field, 'angel');
    expect(screen.getByRole('link', { name: /Hogar Ángel/ })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Protectora de muestra/ })).toBeNull();

    await userEvent.type(field, 'x');
    expect(screen.getByText(/Ninguna tiene «angelx»/)).toBeTruthy();
  });

  it('should say when there is none yet', async () => {
    fakeApi(routes({ [LIST]: { data: [] } }));
    renderWithTexts(<SheltersPage />);

    expect(await screen.findByText('Todavía no hay ninguna protectora')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Apuntar mi protectora' }).getAttribute('href')).toBe(
      '/es/panel',
    );
  });

  it('should offer to try again', async () => {
    fakeApi(routes({ [LIST]: [{ error: 'BAD_REQUEST' }, { data: [{ ...hogar }] }] }));
    renderWithTexts(<SheltersPage />);
    expect(await screen.findByText('No hemos podido buscar protectoras')).toBeTruthy();

    await press('Volver a intentarlo');

    expect(await screen.findByRole('link', { name: /Hogar Ángel/ })).toBeTruthy();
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
    expect(screen.getByText('hola@example.test')).toBeTruthy();
    // Only those who can be adopted, and the one that waits, are on the cover.
    expect(screen.getByRole('img', { name: 'Luna, en Protectora de muestra' })).toBeTruthy();
    expect(screen.queryByRole('img', { name: 'Kira, en Protectora de muestra' })).toBeNull();
  });

  it('should tell dogs from cats when it has both', async () => {
    const animals = [luna, { ...luna, code: 'H-44444', name: 'Simba', species: 'CAT' as const }];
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
    setQuery('animal=H-22222');
    const api = fakeApi({
      ...routes(),
      'GET /api/v1/public/codes/H-22222': {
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
    await waitFor(() => expect(api.of('GET /api/v1/public/codes/H-22222')).toHaveLength(1));
    expect(
      screen
        .getByRole('link', { name: 'En adopción en Protectora de muestra' })
        .getAttribute('href'),
    ).toBe(`/es/shelters/${SHELTER}`);
  });
});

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
const press = (name: RegExp | string) => userEvent.click(screen.getByRole('button', { name }));
const wide = () =>
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));

afterEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

describe('the front door', () => {
  it('should offer the two actions', () => {
    renderWithTexts(<HomeView />);

    const page = within(screen.getByRole('main'));
    expect(page.getByRole('link', { name: /He perdido a mi animal/ }).getAttribute('href')).toBe(
      '/es/lost',
    );
    expect(page.getByRole('link', { name: /He visto o encontrado/ }).getAttribute('href')).toBe(
      '/es/sighting',
    );
  });

  it('should ask nothing of the device until it is told to', async () => {
    const locate = withGeolocation({ lat: 37.3839, lng: -6.0025 });
    const api = fakeApi({ [LIST]: { data: [lostCard, seenCard] } });
    renderWithTexts(<HomeView />);

    expect(screen.getByText(/Para ver qué hay cerca/)).toBeTruthy();
    expect(locate).not.toHaveBeenCalled();
    expect(api.calls).toHaveLength(0);

    await press('Usar mi ubicación');

    expect(await screen.findByRole('link', { name: /Toby/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Gato visto/ }).getAttribute('href')).toContain(
      '/es/explore?sighting=',
    );
    expect(api.of(LIST)[0]!.query.get('lat')).toBe('37.38');

    await press('Cambiar de sitio');
    expect(screen.getByText(/Para ver qué hay cerca/)).toBeTruthy();
  });

  it('should take a written place instead', async () => {
    fakeApi({
      'GET /api/v1/geocoding/suggestions': {
        data: [{ label: 'TRIANA, Sevilla', areaLabel: 'Sevilla', lat: 37.38, lng: -6 }],
      },
      [LIST]: { data: [] },
    });
    renderWithTexts(<HomeView />);

    await userEvent.type(screen.getByLabelText('Buscar una dirección'), 'triana');
    await userEvent.click(await screen.findByRole('button', { name: /TRIANA/ }));

    expect(await screen.findByText('Nada por aquí de momento')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Cerca de Sevilla' })).toBeTruthy();
  });

  it('should try again after a failure', async () => {
    rememberArea({ lat: 37.38, lng: -6 });
    fakeApi({ [LIST]: [{ error: 'BAD_REQUEST' }, { data: [lostCard] }] });
    renderWithTexts(<HomeView />);

    expect(await screen.findByText('No hemos podido mirar cerca')).toBeTruthy();
    await press('Volver a intentarlo');

    expect(await screen.findByRole('link', { name: /Toby/ })).toBeTruthy();
  });

  it('should show the same on a map on a large screen', async () => {
    wide();
    rememberArea({ lat: 37.38, lng: -6 });
    fakeApi({ [LIST]: { data: [lostCard, seenCard] } });
    renderWithTexts(<HomeView />);

    await userEvent.click(await screen.findByRole('button', { name: 'marker Toby' }));
    // The map and the list beside it are two places with two names.
    expect(screen.getByRole('group', { name: 'Mapa de lo que hay cerca' })).toBeTruthy();
    expect(router.push).toHaveBeenCalledWith('/es/H-7K2QX');
    await press('marker Gato visto');
    expect(router.push).toHaveBeenLastCalledWith(expect.stringContaining('?sighting='));
  });

  it('should open a report from the code of a poster', async () => {
    fakeApi({
      'GET /api/v1/public/codes/H-7K2QX': { data: { kind: 'report', report: openReport } },
    });
    renderWithTexts(<HomeView />);

    await userEvent.type(screen.getByLabelText('Código del cartel'), '7k2qx');
    await press('Abrir');

    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/es/H-7K2QX'));
  });

  it.each([
    ['nope', undefined, /no tiene la forma/],
    ['H-22222', { error: 'NOT_AVAILABLE', status: 404 }, /No hay ningún anuncio/],
    ['H-22222', { error: 'BAD_REQUEST' }, /La petición no es correcta/],
  ])('should explain the code %s that leads nowhere', async (code, reply, text) => {
    fakeApi(reply ? { 'GET /api/v1/public/codes/H-22222': reply } : {});
    renderWithTexts(<HomeView />);

    await userEvent.type(screen.getByLabelText('Código del cartel'), `${code}{Enter}`);

    expect(await screen.findByText(text)).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('should open the animal behind an adoption code', async () => {
    const animal = {
      code: 'H-22222',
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
    fakeApi({
      'GET /api/v1/public/codes/H-22222': {
        data: {
          kind: 'adoption',
          animal,
          shelter: { id: '01890000-0000-7000-8000-000000000081', name: 'Protectora de muestra' },
        },
      },
    });
    renderWithTexts(<HomeView />);

    await userEvent.type(screen.getByLabelText('Código del cartel'), 'H-22222{Enter}');

    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/es/shelters?animal=H-22222'));
  });
});

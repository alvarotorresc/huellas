import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeApi } from '../../testing/fake-api';
import { me, verification } from '../../testing/panel-fixtures';
import { setQuery } from '../../testing/navigation';
import { renderWithTexts } from '../../testing/render';
import { forgetCheck, signedIn } from '../account/useSession';
import { PanelScreen } from './PanelScreen';
import { requestOf, webAddress } from './Verification';

vi.mock('next/navigation', () => import('../../testing/navigation'));

const MINE = 'GET /api/v1/verification-requests/mine';
const SEND = 'POST /api/v1/verification-requests';
const account = { ...me, shelters: [] };
const routes = (extra: Parameters<typeof fakeApi>[0] = {}) => ({
  'GET /api/v1/me': { data: account },
  'GET /api/v1/member-invitations': { data: [] },
  [MINE]: { data: [] },
  'GET /api/v1/geocoding/suggestions': {
    data: [{ label: 'CAMINO DE PRUEBA, Sevilla', areaLabel: 'Sevilla', lat: 37.39, lng: -6.01 }],
  },
  ...extra,
});
const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  signedIn(me);
  forgetCheck();
  setQuery('');
});
afterEach(() => localStorage.clear());

describe('asking to be a verified shelter', () => {
  it('should ask for everything at once and say it is being looked at', async () => {
    const api = fakeApi(routes({ [SEND]: { data: verification } }));
    renderWithTexts(<PanelScreen />);

    await userEvent.type(await screen.findByLabelText('Nombre de la asociación'), 'Refugio');
    await press('Pedir la verificación');
    expect(screen.getByText('Revisa los campos marcados.')).toBeTruthy();
    expect(screen.getByText(/Falta situar la sede/)).toBeTruthy();

    await userEvent.click(screen.getByRole('radio', { name: 'Refugio' }));
    await userEvent.type(screen.getByLabelText('Buscar la sede en el mapa'), 'camino');
    await userEvent.click(await screen.findByRole('button', { name: /CAMINO DE PRUEBA/ }));
    await userEvent.type(screen.getByLabelText('Correo'), 'refugio@example.test');
    await userEvent.type(screen.getByLabelText('Teléfono (opcional)'), '600000000');
    await userEvent.type(screen.getByLabelText('Web (opcional)'), 'refugio.example.test');
    await press('Pedir la verificación');

    expect(await screen.findByText('Lo estamos revisando')).toBeTruthy();
    expect(api.of(SEND)[0]!.body).toEqual({
      organisationName: 'Refugio',
      organisationKind: 'SANCTUARY',
      address: 'CAMINO DE PRUEBA, Sevilla',
      location: { lat: 37.39, lng: -6.01 },
      contactEmail: 'refugio@example.test',
      contactPhone: '+34600000000',
      website: 'https://refugio.example.test',
    });
  });

  it('should show why it was turned down and send it again', async () => {
    const PUT = `PUT /api/v1/verification-requests/${verification.id}`;
    const rejected = { ...verification, status: 'REJECTED', rejectionReason: 'Falta el CIF.' };
    const api = fakeApi(routes({ [MINE]: { data: [rejected] }, [PUT]: { data: verification } }));
    renderWithTexts(<PanelScreen />);

    expect(await screen.findByText('Motivo: Falta el CIF.')).toBeTruthy();
    await userEvent.type(screen.getByLabelText('CIF (opcional)'), 'G00000000');
    await press('Pedir la verificación');

    await waitFor(() => expect(api.of(PUT)).toHaveLength(1));
    expect(await screen.findByText('Lo estamos revisando')).toBeTruthy();
  });

  it('should offer to join the shelter that invited', async () => {
    const JOIN = 'POST /api/v1/member-invitations/01890000-0000-7000-8000-0000000000f1/accept';
    const api = fakeApi(
      routes({
        'GET /api/v1/member-invitations': {
          data: [
            {
              id: '01890000-0000-7000-8000-0000000000f1',
              shelterId: me.shelters[0]!.id,
              shelterName: 'Protectora de muestra',
              invitedAt: verification.createdAt,
            },
          ],
        },
        [JOIN]: { error: 'ALREADY_MEMBER', status: 409 },
      }),
    );
    renderWithTexts(<PanelScreen />);

    await userEvent.click(
      await screen.findByRole('button', { name: 'Unirme a Protectora de muestra' }),
    );

    await waitFor(() => expect(api.of(JOIN)).toHaveLength(1));
  });

  it.each([
    ['REVOKED', 'La verificación está retirada'],
    ['APPROVED', /ya no eres miembro/],
  ])('should explain a %s request', async (status, text) => {
    fakeApi(
      routes({ [MINE]: { data: [{ ...verification, status, shelterId: me.shelters[0]!.id }] } }),
    );
    renderWithTexts(<PanelScreen />);

    expect(await screen.findByText(text)).toBeTruthy();
  });

  it('should read web addresses as people write them', () => {
    expect(webAddress('instagram.com/refugio')).toBe('https://instagram.com/refugio');
    expect(webAddress('nada')).toBeUndefined();
    expect(webAddress('')).toBeUndefined();
    expect(
      requestOf({
        organisationName: 'A',
        taxId: '',
        address: '',
        contactEmail: '',
        contactPhone: '',
        website: '',
        social: '',
      }),
    ).toBeNull();
  });
});

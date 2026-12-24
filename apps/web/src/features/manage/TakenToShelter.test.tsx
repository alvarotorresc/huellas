import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { fakeApi } from '../../testing/fake-api';
import { ownSighting } from '../../testing/fixtures';
import { shelter, shelterId } from '../../testing/panel-fixtures';
import { renderWithTexts } from '../../testing/render';
import { AdoptionCode } from '../animals/AdoptionCode';
import { animal } from '../../testing/fixtures';
import { TakenToShelter } from './TakenToShelter';

const DIRECTORY = 'GET /api/v1/public/shelters';
const TRANSFER = `POST /api/v1/sightings/${ownSighting.id}/transfers`;
const ASKED = `GET /api/v1/sightings/${ownSighting.id}/transfers`;
const ACCEPT = 'POST /api/v1/animal-transfers/accept';
const transfer = {
  id: '01890000-0000-7000-8000-0000000000a2',
  status: 'REQUESTED' as const,
  shelter: { id: shelterId, name: shelter.name },
  createdAt: '2026-12-22T11:00:00.000Z',
  resolvedAt: null,
};
const held = { ...ownSighting, inCustody: true, shelter: null };
const { status, verification, interestEmails, matchEmailsEnabled, needs, ...profile } = shelter;
void [status, verification, interestEmails, matchEmailsEnabled, needs];
const card = {
  ...profile,
  verified: true,
  distanceBand: 'LT_1',
  photo: null,
  adoptionCount: 0,
  waitingCount: 0,
};
const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));

describe('taking the animal to a shelter', () => {
  it('should ask which one and tell it, with the key of the sighting', async () => {
    const api = fakeApi({
      [ASKED]: { data: [] },
      [DIRECTORY]: { data: [card] },
      [TRANSFER]: { data: transfer },
    });
    renderWithTexts(<TakenToShelter sighting={held} token="the-key" />);

    await userEvent.click(await screen.findByRole('button', { name: 'Sí, elegir cuál' }));
    await screen.findByRole('radio', { name: /Protectora de muestra/ });
    await press('Avisar a la protectora');
    expect(screen.getByText('Elige a cuál lo has llevado.')).toBeTruthy();
    await userEvent.click(screen.getByRole('radio', { name: /Protectora de muestra/ }));
    await press('Avisar a Protectora de muestra');

    expect(await screen.findByText(/Se lo hemos dicho a Protectora de muestra/)).toBeTruthy();
    expect(api.of(TRANSFER)[0]!.body).toEqual({ shelterId });
    expect(api.of(TRANSFER)[0]!.headers.get('x-sighting-token')).toBe('the-key');
  });

  it('should say why it cannot be asked twice, and when there is none near', async () => {
    fakeApi({
      [ASKED]: { data: [] },
      [DIRECTORY]: [{ data: [] }, { data: [card] }],
      [TRANSFER]: { error: 'TRANSFER_PENDING', status: 409 },
    });
    const first = renderWithTexts(<TakenToShelter sighting={held} token="k" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Sí, elegir cuál' }));
    expect(await screen.findByText(/No hay protectoras verificadas cerca/)).toBeTruthy();
    first.unmount();

    renderWithTexts(<TakenToShelter sighting={held} token="k" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Sí, elegir cuál' }));
    await userEvent.click(await screen.findByRole('radio', { name: /Protectora de muestra/ }));
    await press('Avisar a Protectora de muestra');

    expect(await screen.findByText('Ya hay una solicitud de traspaso pendiente.')).toBeTruthy();
  });

  it('should remember what was asked, and offer again after a no', async () => {
    fakeApi({ [ASKED]: { data: [transfer] } });
    const first = renderWithTexts(<TakenToShelter sighting={held} token="k" />);
    expect(await screen.findByText(/Se lo hemos dicho a Protectora de muestra/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    first.unmount();

    fakeApi({ [ASKED]: { data: [{ ...transfer, status: 'REJECTED' }] } });
    renderWithTexts(<TakenToShelter sighting={held} token="k" />);
    expect(await screen.findByText(/Protectora de muestra no lo aceptó/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sí, elegir cuál' })).toBeTruthy();
  });

  it('should be offered only to somebody who has it, and name who has it already', () => {
    const { container, unmount } = renderWithTexts(
      <TakenToShelter sighting={{ ...held, inCustody: false }} token="k" />,
    );
    expect(container.textContent).toBe('');
    unmount();

    renderWithTexts(
      <TakenToShelter
        sighting={{ ...held, shelter: { id: shelterId, name: shelter.name } }}
        token="k"
      />,
    );
    expect(screen.getByRole('link', { name: shelter.name }).getAttribute('href')).toBe(
      `/es/shelters/${shelterId}`,
    );
  });
});

describe('the code of an adoption', () => {
  it('should bring the profile of the animal into the account', async () => {
    const api = fakeApi({
      [ACCEPT]: [{ error: 'TRANSFER_CODE_INVALID' }, { data: animal }],
    });
    const adopted = vi.fn();
    renderWithTexts(<AdoptionCode onAdopted={adopted} />);

    await press('Tengo un código de adopción');
    await press('Añadir su ficha');
    expect(screen.getByText('Escribe el código que te dio la protectora.')).toBeTruthy();
    await userEvent.type(screen.getByLabelText('Código de adopción'), 'abcde-23456');
    await press('Añadir su ficha');
    await waitFor(() => expect(api.of(ACCEPT)).toHaveLength(1));
    await press('Añadir su ficha');

    await waitFor(() => expect(adopted).toHaveBeenCalledWith(animal));
    expect(api.of(ACCEPT)[1]!.body).toEqual({ code: 'abcde-23456' });
  });
});

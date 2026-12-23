import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { fakeApi } from '../../testing/fake-api';
import { renderWithTexts } from '../../testing/render';
import { PlaceSearch } from './PlaceSearch';

const SUGGEST = 'GET /api/v1/geocoding/suggestions';
const street = { label: 'CALLE BETIS', areaLabel: 'Sevilla', lat: 37.38, lng: -5.99 };

describe('PlaceSearch', () => {
  it('should ask only from three letters and pick with Enter', async () => {
    const api = fakeApi({ [SUGGEST]: { data: [street] } });
    const onPick = vi.fn();
    renderWithTexts(<PlaceSearch onPick={onPick} />);
    const field = screen.getByLabelText('Buscar una dirección');

    await userEvent.type(field, 'be{Enter}');
    expect(api.calls).toHaveLength(0);
    await userEvent.type(field, 'tis');
    await screen.findByRole('button', { name: /CALLE BETIS/ });
    expect(screen.getByText(/CC BY 4.0/)).toBeTruthy();
    await userEvent.type(field, '{Enter}');

    expect(onPick).toHaveBeenCalledWith(street);
    expect((field as HTMLInputElement).value).toBe('');
  });

  it('should say when there is no such address', async () => {
    fakeApi({ [SUGGEST]: { data: [] } });
    renderWithTexts(<PlaceSearch onPick={vi.fn()} />);

    await userEvent.type(screen.getByLabelText('Buscar una dirección'), 'zzzz');

    expect(await screen.findByText(/No encontramos esa dirección/)).toBeTruthy();
  });

  it('should say when the search is down', async () => {
    fakeApi({ [SUGGEST]: { error: 'GEOCODING_UNAVAILABLE', status: 400 } });
    renderWithTexts(<PlaceSearch onPick={vi.fn()} />);

    await userEvent.type(screen.getByLabelText('Buscar una dirección'), 'betis');

    expect(await screen.findByText(/No podemos buscar direcciones/)).toBeTruthy();
  });
});

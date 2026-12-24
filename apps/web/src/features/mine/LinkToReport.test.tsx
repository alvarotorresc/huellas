import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writeStored } from '../../api/storage';
import { fakeApi } from '../../testing/fake-api';
import { ownerMatch, ownerReport, publicSighting, reportId } from '../../testing/fixtures';
import { router } from '../../testing/navigation';
import { renderWithTexts } from '../../testing/render';
import { LinkToReport } from './LinkToReport';

vi.mock('next/navigation', () => import('../../testing/navigation'));

const REPORTS = 'GET /api/v1/lost-reports';
const PROPOSE = `POST /api/v1/lost-reports/${reportId}/matches`;
const ME = 'GET /api/v1/me';
const me = { data: { id: '1', email: 'marta@example.test' } };
const press = async (name: string) => userEvent.click(await screen.findByRole('button', { name }));

beforeEach(() => writeStored('session', JSON.stringify({ email: 'marta@example.test' })));
afterEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

describe('a sighting the owner recognises', () => {
  it('should be linked to the report and opened to decide on it', async () => {
    const api = fakeApi({
      [REPORTS]: { data: [ownerReport] },
      [PROPOSE]: { data: ownerMatch },
      [ME]: me,
    });
    renderWithTexts(<LinkToReport sighting={publicSighting} />);

    await press('¿Es Toby? Añadirlo a su anuncio');

    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith(
        `/es/mine?report=${reportId}&match=${ownerMatch.id}`,
      ),
    );
    expect(api.of(PROPOSE)[0]!.body).toEqual({ sightingId: publicSighting.id });
  });

  it('should explain why it does not fit before adding it anyway', async () => {
    const api = fakeApi({
      [REPORTS]: { data: [ownerReport] },
      [PROPOSE]: [{ error: 'DOES_NOT_FIT', status: 409 }, { data: ownerMatch }],
      [ME]: me,
    });
    // The fake answers have no details: the API names each filter that failed.
    const fake = window.fetch.bind(window);
    let first = true;
    vi.stubGlobal('fetch', async (input: URL, init?: RequestInit) => {
      const response = await fake(input, init);
      if (init?.method !== 'POST' || !first) return response;
      first = false;
      const details = [
        { field: 'sightingId', code: 'BEFORE_LOSS' },
        { field: 'sightingId', code: 'TOO_FAR' },
      ];
      return new Response(
        JSON.stringify({ error: { code: 'DOES_NOT_FIT', message: '', details } }),
        { status: 409 },
      );
    });
    renderWithTexts(<LinkToReport sighting={publicSighting} />);

    await press('¿Es Toby? Añadirlo a su anuncio');
    expect(await screen.findByText('Se vio antes de que Toby se perdiera.')).toBeTruthy();
    expect(screen.getByText('Se vio a más de 26 km de donde se perdió Toby.')).toBeTruthy();
    await press('Añadirlo de todos modos');

    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(api.of(PROPOSE)[1]!.body).toEqual({
      sightingId: publicSighting.id,
      acknowledgeMismatch: true,
    });
  });

  it('should say that a cat cannot be the dog that is missing', async () => {
    fakeApi({ [REPORTS]: { data: [ownerReport] }, [ME]: me });
    renderWithTexts(<LinkToReport sighting={{ ...publicSighting, species: 'CAT' }} />);

    expect(await screen.findByText(/Es un gato y tu anuncio es de un perro/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('should offer nothing to whoever has no report open', async () => {
    const api = fakeApi({ [REPORTS]: { data: [] }, [ME]: me });
    const { container } = renderWithTexts(<LinkToReport sighting={publicSighting} />);

    await waitFor(() => expect(api.of(REPORTS)).toHaveLength(1));
    expect(container.textContent).toBe('');
  });
});

import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyLoss, saveLoss } from '../../drafts/loss-draft';
import { fakeApi } from '../../testing/fake-api';
import { me, ownerMatch, ownerReport, reportId } from '../../testing/fixtures';
import { setQuery } from '../../testing/navigation';
import { renderWithTexts } from '../../testing/render';
import { forgetCheck, signedIn } from '../account/useSession';
import { Tabs } from '../shell/Tabs';
import { Comeback } from './Comeback';

vi.mock('next/navigation', () => import('../../testing/navigation'));

afterEach(() => {
  localStorage.clear();
  setQuery('');
  vi.clearAllMocks();
});

const routes = () => ({
  'GET /api/v1/me': { data: me },
  'GET /api/v1/lost-reports': { data: [ownerReport] },
  [`GET /api/v1/lost-reports/${reportId}/matches`]: { data: [ownerMatch] },
});

describe('coming back to the home screen', () => {
  it('should show the animal and what is waiting', async () => {
    signedIn(me);
    forgetCheck();
    fakeApi(routes());
    renderWithTexts(
      <>
        <Comeback />
        <Tabs current="home" />
      </>,
    );

    expect(await screen.findByRole('heading', { name: 'Toby' })).toBeTruthy();
    expect(screen.getByText('Hay un aviso por mirar.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ver sus avisos: Toby' }).getAttribute('href')).toBe(
      '/es/mine',
    );
    expect(screen.getByRole('link', { name: /Toby.*avisos por mirar/ })).toBeTruthy();
  });

  it('should ask nothing and show nothing to whoever is not signed in', () => {
    const api = fakeApi({});
    renderWithTexts(<Comeback />);

    expect(screen.queryByRole('heading')).toBeNull();
    expect(api.calls).toHaveLength(0);
  });

  it('should offer to go on with a loss left halfway', () => {
    saveLoss({ ...emptyLoss(), values: { ...emptyLoss().values, species: 'DOG', name: 'Toby' } });
    renderWithTexts(<Comeback />);

    expect(screen.getByRole('heading', { name: 'El anuncio de Toby está a medias' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Seguir donde lo dejé' }).getAttribute('href')).toBe(
      '/es/lost',
    );
  });

  it('should say when Google could not sign in', () => {
    setQuery('authError=INVALID_GOOGLE_TOKEN');
    renderWithTexts(<Comeback />);

    expect(screen.getByRole('alert').textContent).toContain('No hemos podido entrar con Google');
  });
});

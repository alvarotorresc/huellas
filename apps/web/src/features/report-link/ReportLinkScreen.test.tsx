import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReportLinkView } from '@huellas/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeApi } from '../../testing/fake-api';
import { openReport } from '../../testing/fixtures';
import { renderWithTexts } from '../../testing/render';
import { ReportLinkScreen } from './ReportLinkScreen';

const VIEW = 'POST /api/v1/report-links/view';
const KEEP = 'POST /api/v1/report-links/keep';
const open: ReportLinkView = {
  code: 'H-7K2QX',
  name: 'Toby',
  species: 'DOG',
  status: 'OPEN',
  action: 'RENEW',
};
const archived: ReportLinkView = { ...open, status: 'ARCHIVED', action: 'REOPEN' };

const show = () => renderWithTexts(<ReportLinkScreen token="r.report.signature" />);
const heading = (name: string) => screen.findByRole('heading', { level: 1, name });
const press = async (name: string) => userEvent.click(await screen.findByRole('button', { name }));

afterEach(() => sessionStorage.clear());

describe('the reminder of a report, from its email', () => {
  it('should keep it open in one tap, and offer to close it with the account', async () => {
    const api = fakeApi({ [VIEW]: { data: open }, [KEEP]: { data: open } });
    show();

    await heading('¿Sigues buscando a Toby?');
    expect(api.of(KEEP)).toHaveLength(0);
    expect(
      screen.getByRole('link', { name: 'Ya no: cerrar el anuncio' }).getAttribute('href'),
    ).toBe('/es/mine?code=H-7K2QX&close=1');
    await press('Sí, sigo buscando');

    await heading('Sigue publicado');
    expect(api.of(KEEP)[0]!.body).toEqual({ token: 'r.report.signature' });
  });

  it('should show who is being looked for, with one of the pack beside', async () => {
    fakeApi({
      [VIEW]: { data: open },
      'GET /api/v1/public/lost-reports/H-7K2QX': { data: openReport },
    });
    const { container } = show();

    expect(await screen.findByRole('img', { name: 'Foto de Toby' })).toBeTruthy();
    expect(container.querySelector('[data-pack]')).toBeTruthy();
  });

  it('should publish again one that was put away', async () => {
    fakeApi({ [VIEW]: { data: archived }, [KEEP]: { data: open } });
    show();

    await heading('Archivamos el anuncio de Toby');
    await press('Volver a publicarlo');

    await heading('Vuelve a estar publicado');
  });

  it('should name the animal of a report without a name by its kind', async () => {
    fakeApi({ [VIEW]: { data: { ...open, name: null, species: 'CAT' } } });
    show();

    await heading('¿Sigues buscando a tu gato?');
  });

  it.each([
    [{ ...open, status: 'CLOSED' as const, action: null }, 'El anuncio ya está cerrado'],
    [
      { ...open, status: 'ARCHIVED' as const, action: null },
      'Este anuncio ya no se puede publicar así',
    ],
  ])('should say when there is nothing left to do', async (view, title) => {
    fakeApi({ [VIEW]: { data: view } });
    show();

    await heading(title);
    // The animal may not be back: nothing is drawn next to it.
    expect(document.querySelector('[data-pack]')).toBeNull();
    expect(within(screen.getByRole('main')).queryByRole('button')).toBeNull();
    expect(screen.getByRole('link', { name: 'Ir a mi anuncio' })).toBeTruthy();
  });

  it('should explain a link that is no longer good', async () => {
    fakeApi({ [VIEW]: { error: 'LINK_EXPIRED' } });
    show();

    await heading('Este enlace ya no sirve');
    expect(within(screen.getByRole('main')).queryByRole('button')).toBeNull();
  });

  it('should read the report again when keeping it is refused', async () => {
    const closed = { ...open, status: 'CLOSED' as const, action: null };
    const api = fakeApi({
      [VIEW]: [{ data: open }, { data: closed }],
      [KEEP]: { error: 'REPORT_NOT_OPEN', status: 409 },
    });
    show();

    await press('Sí, sigo buscando');

    await heading('El anuncio ya está cerrado');
    expect(api.of(VIEW)).toHaveLength(2);
  });

  it('should offer to try again when it cannot be read', async () => {
    fakeApi({ [VIEW]: [{ error: 'BAD_REQUEST' }, { data: open }] });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    show();

    await screen.findByRole('button', { name: 'Volver a intentarlo' });
    expect(document.querySelector('[data-pack]')).toBeNull();
    await press('Volver a intentarlo');

    await heading('¿Sigues buscando a Toby?');
  });
});

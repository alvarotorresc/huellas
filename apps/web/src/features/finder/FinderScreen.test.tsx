import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { FinderContact } from '@huellas/shared';
import { describe, expect, it, vi } from 'vitest';
import { fakeApi } from '../../testing/fake-api';
import { openReport } from '../../testing/fixtures';
import { renderWithTexts } from '../../testing/render';
import { FinderScreen } from './FinderScreen';

vi.mock('next/navigation', () => import('../../testing/navigation'));

const VIEW = 'POST /api/v1/contact-requests/view';
const ANSWER = 'POST /api/v1/contact-requests/answer';
const UNDO = 'POST /api/v1/contact-requests/undo';

const asked: FinderContact = {
  report: openReport,
  sightingId: '01a2a458-e043-787f-9e6a-e734a8677798',
  canAnswer: true,
  answer: null,
  expiresAt: '2026-12-30T10:00:00.000Z',
  confirmed: false,
  canUndo: false,
};
const given: FinderContact = {
  ...asked,
  canAnswer: false,
  answer: true,
  expiresAt: null,
  canUndo: true,
};
const refused: FinderContact = { ...given, answer: false, canUndo: false };
/** Shown to the family at once: nobody was asked. */
const confirmed: FinderContact = { ...given, answer: null, confirmed: true };
/** The family no longer says it is their animal. */
const withdrawn: FinderContact = { ...confirmed, confirmed: false };

const press = (name: RegExp | string) => userEvent.click(screen.getByRole('button', { name }));
const heading = (name: RegExp | string) => screen.findByRole('heading', { level: 1, name });
const open = () => renderWithTexts(<FinderScreen token="c.match.signature" />);

describe('the question of a family', () => {
  it('should say who asks, what each answer does, and show the animal', async () => {
    const api = fakeApi({ [VIEW]: { data: asked } });
    open();

    await heading('La familia de Toby quiere contactar contigo');
    expect(screen.getByText(/web para encontrar animales perdidos/)).toBeTruthy();
    expect(screen.getByText(/Avisaste de un perro/)).toBeTruthy();
    expect(screen.getByText(/Si dices que sí, verán el teléfono o el correo/)).toBeTruthy();
    expect(screen.getByText(/Si dices que no, no ven nada/)).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Foto 1 del animal que buscan' })).toBeTruthy();
    expect(screen.getByText(/Puedes contestar hasta el/)).toBeTruthy();
    expect(api.of(VIEW)[0]!.body).toEqual({ token: 'c.match.signature' });
    // Nothing is answered by opening the link.
    expect(api.of(ANSWER)).toHaveLength(0);
  });

  it('should give the contact, and let the answer be taken back with a reason', async () => {
    const api = fakeApi({
      [VIEW]: { data: asked },
      [ANSWER]: { data: given },
      [UNDO]: { data: refused },
    });
    open();
    await heading(/quiere contactar/);

    await press('Sí, darles mi contacto');
    await heading('Les has dado tu contacto');
    expect(api.of(ANSWER)[0]!.body).toEqual({ token: 'c.match.signature', grant: true });

    await press('No les conozco o no es su animal');
    await press('Dejarlo como está');
    expect(api.of(UNDO)).toHaveLength(0);
    await press('No les conozco o no es su animal');
    await userEvent.click(screen.getByRole('radio', { name: 'Me piden dinero' }));
    await press('Deshacer y denunciar');

    await heading('Deshecho');
    expect(api.of(UNDO)[0]!.body).toEqual({ token: 'c.match.signature', reason: 'SCAM' });
    expect(within(screen.getByRole('main')).queryByRole('button')).toBeNull();
  });

  it('should take a no and say it will not ask again', async () => {
    const api = fakeApi({ [VIEW]: { data: asked }, [ANSWER]: { data: refused } });
    open();
    await heading(/quiere contactar/);

    await press('No dárselo');

    await heading('No les damos tu contacto');
    expect(screen.getByRole('status').textContent).toContain('No te volveremos a preguntar');
    expect(api.of(ANSWER)[0]!.body).toEqual({ token: 'c.match.signature', grant: false });
  });

  it('should undo a confirmation nobody asked about', async () => {
    const api = fakeApi({ [VIEW]: { data: confirmed }, [UNDO]: { data: refused } });
    open();
    await heading('La familia de Toby dice que es su animal');

    await press('No les conozco o no es su animal');
    await press('Deshacer y denunciar');

    await heading('Deshecho');
    expect(api.of(UNDO)[0]!.body).toEqual({ token: 'c.match.signature' });
  });

  it('should not say a confirmation stands once the family has taken it back', async () => {
    fakeApi({ [VIEW]: { data: withdrawn } });
    open();

    await heading('La confirmación ya no vale');
    expect(screen.getByRole('button', { name: /no es su animal/ })).toBeTruthy();
  });

  it('should read the link again when the question is over meanwhile', async () => {
    const over = { ...asked, canAnswer: false, expiresAt: null, report: null };
    fakeApi({
      [VIEW]: [{ data: asked }, { data: over }],
      [ANSWER]: { error: 'CONTACT_REQUEST_CLOSED', status: 409 },
    });
    open();
    await heading(/quiere contactar/);

    await press('Sí, darles mi contacto');

    await heading('Ya no hace falta contestar');
  });

  it('should keep the answers there after a failure', async () => {
    fakeApi({ [VIEW]: { data: asked }, [ANSWER]: [{ error: 'BAD_REQUEST' }, { data: refused }] });
    open();
    await heading(/quiere contactar/);

    await press('No dárselo');
    expect((await screen.findByRole('alert')).textContent).toContain('La petición');
    await press('No dárselo');

    await heading('No les damos tu contacto');
  });

  it('should ask without a name or a public report', async () => {
    fakeApi({ [VIEW]: { data: { ...asked, report: null } } });
    open();

    await heading('Una familia quiere contactar contigo');
    expect(screen.getByText(/Avisaste de un animal/)).toBeTruthy();
    expect(within(screen.getByRole('main')).queryByRole('img')).toBeNull();
  });

  it('should say a link that no longer works, without anything to do', async () => {
    fakeApi({ [VIEW]: { error: 'LINK_EXPIRED' } });
    open();

    await heading('Este enlace ya no sirve');
    expect(within(screen.getByRole('main')).queryByRole('button')).toBeNull();
  });

  it('should try again after a failure to open', async () => {
    fakeApi({ [VIEW]: [{ error: 'BAD_REQUEST' }, { data: asked }] });
    open();
    await screen.findByText('No hemos podido abrirlo');

    await press('Volver a intentarlo');

    await waitFor(() => expect(screen.queryByText('No hemos podido abrirlo')).toBeNull());
    await heading(/quiere contactar/);
  });
});

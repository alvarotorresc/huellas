import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writeStored } from '../../api/storage';
import { withPictures } from '../../testing/browser';
import { fakeApi } from '../../testing/fake-api';
import { ownSighting, sightingId, me as account } from '../../testing/fixtures';
import { router } from '../../testing/navigation';
import { packIsAway, renderWithTexts } from '../../testing/render';
import { keepPending, loadPending } from '../account/pending';
import { isOwnSighting, rememberOwnSighting } from '../sighting/own';
import { keepSession, keptSession } from '../sighting/session';
import { changesOf, editOf } from './changes';
import { ManageSighting } from './ManageSighting';

const captcha = vi.hoisted(() => ({ prepare: vi.fn(), take: vi.fn() }));
vi.mock('next/navigation', () => import('../../testing/navigation'));
vi.mock('../../api/captcha', () => ({ captchaSource: () => captcha }));

const EXCHANGE = 'POST /api/v1/auth/sighting-link/exchange';
const OWN = `GET /api/v1/sightings/${sightingId}`;
const PATCH = `PATCH /api/v1/sightings/${sightingId}`;
const session = { data: { sightingId, sightingToken: 'from-link' } };

const press = (name: RegExp | string) => userEvent.click(screen.getByRole('button', { name }));
const at = (hash: string) => window.history.replaceState(null, '', `/e${hash}`);
const form = () => screen.findByRole('button', { name: 'Guardar los cambios' });

beforeEach(() => {
  captcha.take.mockResolvedValue('solved');
  at('');
});

afterEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  vi.clearAllMocks();
});

describe('changesOf', () => {
  it('should send nothing when nothing changed', () => {
    expect(changesOf(ownSighting, editOf(ownSighting))).toEqual({});
  });

  it('should send what changed', () => {
    const edit = {
      ...editOf(ownSighting),
      comment: ' ',
      marksNote: 'Cojea mucho',
      inCustody: true,
      currentLocation: 'HOME' as const,
      phone: '600000000',
      colors: ['BLACK' as const],
      size: undefined,
      marks: [],
      noMarksSeen: true,
    };

    expect(changesOf(ownSighting, edit)).toEqual({
      comment: null,
      marksNote: 'Cojea mucho',
      inCustody: true,
      currentLocation: 'HOME',
      contact: { phone: '+34600000000', email: 'finder@example.test' },
      colors: ['BLACK'],
      size: null,
      marks: [],
      noMarksSeen: true,
    });
  });

  it('should leave alone what may no longer change', () => {
    const locked = { ...ownSighting, editableFields: ['comment'] };
    const edit = { ...editOf(locked), comment: 'x', colors: [], email: '' };

    expect(changesOf(locked, edit)).toEqual({ comment: 'x' });
  });
});

describe('one’s own sighting', () => {
  it('should open from the link of the email and clean the address', async () => {
    rememberOwnSighting(sightingId);
    at('#s.link.signature');
    const api = fakeApi({ [EXCHANGE]: session, [OWN]: { data: ownSighting } });
    renderWithTexts(<ManageSighting />);

    await form();
    expect(api.of(EXCHANGE)[0]!.body).toEqual({ token: 's.link.signature' });
    expect(api.of(OWN)[0]!.headers.get('x-sighting-token')).toBe('from-link');
    expect(window.location.hash).toBe('');
    expect(keptSession()?.sightingToken).toBe('from-link');
  });

  it('should ask before opening a sighting published somewhere else', async () => {
    at('#s.link.signature');
    fakeApi({ [EXCHANGE]: session, [OWN]: { data: ownSighting } });
    renderWithTexts(<ManageSighting />);

    expect(await screen.findByRole('heading', { name: '¿Es tu aviso?' })).toBeTruthy();
    expect(screen.getByText(/no escribas nada/)).toBeTruthy();
    // Nobody can say whether it is theirs without seeing it.
    expect(screen.getByRole('img', { name: 'Foto del animal del aviso' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Guardar los cambios' })).toBeNull();
    expect(keptSession()).toBeNull();

    await press('Sí, es mío');
    await form();
    expect(keptSession()?.sightingToken).toBe('from-link');
    expect(isOwnSighting(sightingId)).toBe(true);
  });

  it('should read with the account the sighting a notification was about', async () => {
    window.history.replaceState(null, '', `/e?sighting=${sightingId}`);
    const api = fakeApi({ [OWN]: { data: ownSighting } });
    renderWithTexts(<ManageSighting />);

    await form();
    expect(api.of(OWN)[0]!.headers.get('x-sighting-token')).toBeNull();
  });

  it('should start the days over for whoever still has the animal', async () => {
    keepSession({ sightingId, sightingToken: 'kept' });
    const held = { ...ownSighting, inCustody: true, expiresOn: '2027-02-01' };
    const RENEW = `POST /api/v1/sightings/${sightingId}/renew`;
    const api = fakeApi({ [OWN]: { data: held }, [RENEW]: { data: held } });
    renderWithTexts(<ManageSighting />);

    expect(await screen.findByText(/sale del mapa el 1 de febrero/)).toBeTruthy();
    await press('Sigue conmigo');

    expect(await screen.findByText('Anotado. Sigue en el mapa.')).toBeTruthy();
    expect(api.of(RENEW)[0]!.headers.get('x-sighting-token')).toBe('kept');
  });

  it('should save what was corrected', async () => {
    keepSession({ sightingId, sightingToken: 'kept' });
    const corrected = { ...ownSighting, comment: 'En la clínica.' };
    const api = fakeApi({ [OWN]: { data: ownSighting }, [PATCH]: { data: corrected } });
    renderWithTexts(<ManageSighting />);
    await form();

    await press('Guardar los cambios');
    expect(api.of(PATCH)).toHaveLength(0);
    const comment = screen.getByLabelText(/que ayude/);
    await userEvent.clear(comment);
    await userEvent.type(comment, 'En la clínica.');
    await press('Guardar los cambios');

    expect(await screen.findByText('Cambios guardados.')).toBeTruthy();
    expect(api.of(PATCH)[0]!.body).toEqual({ comment: 'En la clínica.' });
  });

  it('should show how it is left on the web, without what stays out of it', async () => {
    keepSession({ sightingId, sightingToken: 'kept' });
    const contact = { phone: '+34600123456', email: 'finder@example.test' };
    fakeApi({ [OWN]: { data: { ...ownSighting, contact } } });
    renderWithTexts(<ManageSighting />);
    await form();
    const preview = screen.getByRole('region', { name: 'Así queda en la web' });

    const comment = screen.getByLabelText(/que ayude/);
    await userEvent.clear(comment);
    await userEvent.type(comment, 'Iba hacia el puente.');

    expect(within(preview).getByText(/Iba hacia el puente\./)).toBeTruthy();
    expect(preview.textContent).not.toMatch(/600123456|finder@/);
    expect(within(preview).getByText(/^Tu teléfono y tu correo/)).toBeTruthy();
  });

  it('should ask for a contact and a place before saying it is held', async () => {
    keepSession({ sightingId, sightingToken: 'kept' });
    const anonymous = { ...ownSighting, contact: null };
    const api = fakeApi({ [OWN]: { data: anonymous }, [PATCH]: { error: 'BAD_REQUEST' } });
    renderWithTexts(<ManageSighting />);
    await form();

    await userEvent.click(screen.getByRole('switch', { name: /Ahora lo tengo conmigo/ }));
    await press('Guardar los cambios');
    expect(screen.getByText('Di dónde está ahora.')).toBeTruthy();
    await userEvent.click(screen.getByRole('radio', { name: 'En mi casa' }));
    await userEvent.type(screen.getByLabelText('Teléfono'), '600000000');
    await press('Guardar los cambios');

    expect(await screen.findByText(/La petición no es correcta/)).toBeTruthy();
    expect(api.of(PATCH)[0]!.body).toMatchObject({ inCustody: true, currentLocation: 'HOME' });
  });

  it('should only offer what a confirmed sighting may still change', async () => {
    keepSession({ sightingId, sightingToken: 'kept' });
    fakeApi({
      [OWN]: {
        data: {
          ...ownSighting,
          status: 'CONFIRMED',
          inCustody: true,
          currentLocation: 'VET',
          editableFields: ['comment', 'currentLocation', 'photo', 'marksNote'],
          links: [{ reportCode: 'H-7K2QX', reportName: 'Toby' }],
        },
      },
    });
    renderWithTexts(<ManageSighting />);
    await form();

    expect(screen.getByText(/La familia ha confirmado/)).toBeTruthy();
    expect(screen.getByText('Has dicho que puede ser Toby.')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'En un veterinario' })).toBeTruthy();
    expect(screen.queryByLabelText('Teléfono')).toBeNull();
    expect(screen.queryByRole('button', { name: /color, tamaño/ })).toBeNull();
  });

  it('should change and remove the photo', async () => {
    keepSession({ sightingId, sightingToken: 'kept' });
    withPictures();
    const api = fakeApi({
      [OWN]: [{ data: ownSighting }, { data: { ...ownSighting, photo: null } }],
      [`PUT /api/v1/sightings/${sightingId}/photo`]: { data: ownSighting },
      [`DELETE /api/v1/sightings/${sightingId}/photo`]: { status: 204 },
    });
    renderWithTexts(<ManageSighting />);
    await form();

    await userEvent.upload(
      screen.getByLabelText(/Cambiar la foto/),
      new File(['x'], 'a.jpg', { type: 'image/jpeg' }),
    );
    expect(await screen.findByText('Foto guardada.')).toBeTruthy();
    await press('Quitar la foto');

    expect(await screen.findByText('Foto quitada.')).toBeTruthy();
    expect(screen.getByLabelText(/Añadir una foto/)).toBeTruthy();
    expect(api.calls.map((call) => call.method)).toEqual(['GET', 'PUT', 'DELETE', 'GET']);
  });

  it('should close only after a second answer', async () => {
    keepSession({ sightingId, sightingToken: 'kept' });
    const close = `POST /api/v1/sightings/${sightingId}/close`;
    const api = fakeApi({
      [OWN]: { data: ownSighting },
      [close]: { data: { ...ownSighting, status: 'CLOSED', editableFields: [] } },
    });
    renderWithTexts(<ManageSighting />);
    await form();

    await press('Cerrar este aviso');
    await press('Dejarlo abierto');
    expect(api.of(close)).toHaveLength(0);
    await press('Cerrar este aviso');
    await press('Sí, cerrar el aviso');

    expect(await screen.findByRole('heading', { name: 'Aviso cerrado' })).toBeTruthy();
    expect(packIsAway()).toBe(true);
  });

  it('should say when an archived one is only for reading', async () => {
    keepSession({ sightingId, sightingToken: 'kept' });
    fakeApi({ [OWN]: { data: { ...ownSighting, status: 'ARCHIVED', editableFields: [] } } });
    renderWithTexts(<ManageSighting />);

    expect(await screen.findByText('Este aviso está cerrado.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Guardar los cambios' })).toBeNull();
  });

  it('should ask for a new link when the session runs out', async () => {
    keepSession({ sightingId, sightingToken: 'old' });
    fakeApi({ [OWN]: { data: ownSighting }, [PATCH]: { error: 'UNAUTHORIZED', status: 401 } });
    renderWithTexts(<ManageSighting />);
    await form();

    await userEvent.type(screen.getByLabelText(/que ayude/), '!');
    await press('Guardar los cambios');

    expect(await screen.findByRole('heading', { name: 'Este enlace ya no sirve' })).toBeTruthy();
  });

  it('should send a new link to the address that was left', async () => {
    at('#s.old.signature');
    const resend = 'POST /api/v1/sightings/magic-link';
    const api = fakeApi({
      [EXCHANGE]: { error: 'LINK_EXPIRED' },
      [resend]: [{ error: 'BAD_REQUEST' }, { status: 202, data: {} }],
    });
    renderWithTexts(<ManageSighting />);
    const field = await screen.findByLabelText('El correo que dejaste en el aviso');

    await press('Enviarme el enlace');
    expect(screen.getByText('Revisa el correo.')).toBeTruthy();
    await userEvent.type(field, 'finder@example.test');
    await press('Enviarme el enlace');
    expect(await screen.findByText(/La petición no es correcta/)).toBeTruthy();
    await press('Enviarme el enlace');

    expect(await screen.findByText(/Si ese correo tiene avisos/)).toBeTruthy();
    expect(api.of(resend).at(-1)!.body).toEqual({
      email: 'finder@example.test',
      captcha: 'solved',
    });
  });

  it('should explain an address without a sighting', async () => {
    at('');
    const api = fakeApi({});
    renderWithTexts(<ManageSighting />);

    expect(
      await screen.findByText(/Aquí no hay ningún aviso|Abre el enlace del correo/),
    ).toBeTruthy();
    expect(api.calls).toHaveLength(0);
  });

  const VIEW = 'POST /api/v1/auth/link/view';
  const EXCHANGE_LINK = 'POST /api/v1/auth/link/exchange';
  const signedInAs = (email: string) => ({
    [VIEW]: { data: { email } },
    [EXCHANGE_LINK]: { data: { me: { ...account, email }, isNewAccount: false } },
  });

  it('should sign in with the link of the email and go back where it was asked', async () => {
    keepPending({ email: 'Marta@example.test', sentAt: Date.now(), returnTo: '/es/lost' });
    at('#challenge.signature');
    const api = fakeApi(signedInAs('marta@example.test'));
    renderWithTexts(<ManageSighting />);

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/es/lost'));
    expect(api.of(EXCHANGE_LINK)[0]!.body).toMatchObject({
      token: 'challenge.signature',
      platform: 'WEB',
    });
    expect(window.location.hash).toBe('');
    expect(loadPending()).toBeNull();
  });

  it.each([
    ['that asked for nothing', null],
    ['waiting for another address', 'marta@example.test'],
  ])('should not sign in on its own a browser %s', async (_case, waiting) => {
    if (waiting) keepPending({ email: waiting, sentAt: Date.now(), returnTo: '/es/lost' });
    writeStored('session', JSON.stringify({ email: 'marta@example.test' }));
    // A link works once, so each case has its own.
    at(`#theirs.${waiting ?? 'nothing'}`);
    const api = fakeApi(signedInAs('somebody@example.test'));
    renderWithTexts(<ManageSighting />);

    expect(await screen.findByText(/como somebody@example.test/)).toBeTruthy();
    expect(screen.getByText('Ahora estás dentro como marta@example.test.')).toBeTruthy();
    expect(window.location.hash).toBe('');
    expect(api.of(EXCHANGE_LINK)).toHaveLength(0);

    await press('Entrar');

    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    expect(api.of(EXCHANGE_LINK)).toHaveLength(1);
  });

  it('should open the question of a family, and keep it through a reload', async () => {
    at('#c.match.signature');
    const VIEW_REQUEST = 'POST /api/v1/contact-requests/view';
    const api = fakeApi({ [VIEW_REQUEST]: { error: 'LINK_EXPIRED' } });
    const first = renderWithTexts(<ManageSighting />);
    expect(await screen.findByRole('heading', { name: 'Este enlace ya no sirve' })).toBeTruthy();
    expect(window.location.hash).toBe('');
    first.unmount();

    renderWithTexts(<ManageSighting />);

    expect(await screen.findByRole('heading', { name: 'Este enlace ya no sirve' })).toBeTruthy();
    // Only these: the account signed in just before may still be asking who it is.
    expect(api.of(VIEW_REQUEST).map((call) => call.body)).toEqual([
      { token: 'c.match.signature' },
      { token: 'c.match.signature' },
    ]);
  });

  it('should offer to sign in again when the link is no longer good', async () => {
    at('#spent.signature');
    fakeApi({ 'POST /api/v1/auth/link/view': { error: 'LINK_EXPIRED', status: 400 } });
    renderWithTexts(<ManageSighting />);

    expect(await screen.findByRole('button', { name: 'Mandadme un código' })).toBeTruthy();
  });

  it('should treat a sighting that is gone as none', async () => {
    keepSession({ sightingId, sightingToken: 'kept' });
    fakeApi({ [OWN]: { error: 'NOT_FOUND', status: 404 } });
    renderWithTexts(<ManageSighting />);

    expect(await screen.findByText(/Abre el enlace del correo/)).toBeTruthy();
  });

  it('should try again after a failure', async () => {
    keepSession({ sightingId, sightingToken: 'kept' });
    fakeApi({ [OWN]: [{ error: 'BAD_REQUEST' }, { data: ownSighting }] });
    renderWithTexts(<ManageSighting />);

    await screen.findByText('No hemos podido abrir tu aviso');
    await press('Volver a intentarlo');

    await waitFor(async () => expect(await form()).toBeTruthy());
  });
});

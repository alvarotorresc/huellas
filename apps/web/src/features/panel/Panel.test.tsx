import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dataOf, fakeApi } from '../../testing/fake-api';
import {
  interest,
  intake,
  luna,
  matched,
  me,
  member,
  shelter,
  shelterId,
  transfer,
} from '../../testing/panel-fixtures';
import { router, setQuery } from '../../testing/navigation';
import { renderWithTexts } from '../../testing/render';
import { forgetCheck, signedIn } from '../account/useSession';
import { shown } from './Intakes';
import { animalInput, emptyAnimal, valuesOfShelterAnimal } from './AnimalForm';
import { PanelScreen } from './PanelScreen';
import { emailList } from './Profile';

vi.mock('next/navigation', () => import('../../testing/navigation'));
vi.mock('../../photos/reduce', () => ({
  reducePhoto: (file: File) =>
    file.name === 'broken.jpg'
      ? Promise.reject(new Error('unreadable'))
      : Promise.resolve(new Blob(['photo'], { type: 'image/jpeg' })),
}));

const base = `/api/v1/shelters/${shelterId}`;
const INTAKES = `GET ${base}/sightings`;
const PUBLISH = `POST ${base}/sightings`;
const TRANSFERS = `GET ${base}/transfers`;
const ANIMALS = `GET ${base}/animals`;
const PATCH_ANIMAL = `PATCH ${base}/animals/${luna.id}`;
const PAGE = `GET /api/v1/public/shelters/${shelterId}`;
const INTERESTS = `GET ${base}/animals/${luna.id}/interests`;

const routes = (extra: Parameters<typeof fakeApi>[0] = {}) => ({
  'GET /api/v1/me': { data: me },
  'GET /api/v1/member-invitations': { data: [] },
  [`GET ${base}`]: { data: shelter },
  [INTAKES]: { data: [intake, matched] },
  [TRANSFERS]: { data: [transfer] },
  [ANIMALS]: { data: [luna] },
  [INTERESTS]: { data: [interest] },
  ...extra,
});

const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const heading = (name: string | RegExp) => screen.findByRole('heading', { name });
const show = (query = '') => {
  setQuery(query);
  return renderWithTexts(<PanelScreen />);
};

beforeEach(() => {
  signedIn(me);
  forgetCheck();
  setQuery('');
  URL.createObjectURL = vi.fn(() => 'blob:photo');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

describe('the panel of a shelter', () => {
  it('should ask to sign in first', () => {
    localStorage.clear();
    show();

    expect(screen.getByLabelText('Tu correo')).toBeTruthy();
  });

  it('should show an invitation to a second shelter, and go to it once joined', async () => {
    const invitation = {
      id: '01890000-0000-7000-8000-0000000000f1',
      shelterId: '01890000-0000-7000-8000-0000000000f2',
      shelterName: 'Refugio Ribera',
      invitedAt: '2026-12-22T10:00:00.000Z',
    };
    const JOIN = `POST /api/v1/member-invitations/${invitation.id}/accept`;
    const api = fakeApi(
      routes({
        'GET /api/v1/member-invitations': { data: [invitation] },
        [JOIN]: { data: member },
      }),
    );
    show();

    await heading('Adopciones');
    await press('Unirme a Refugio Ribera');

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith(`/es/panel?shelter=${invitation.shelterId}`),
    );
    expect(api.of(JOIN)).toHaveLength(1);
  });

  it('should open on the animals that need a home, before those who have one', async () => {
    const home = { ...luna, id: '01890000-0000-7000-8000-0000000000e9', name: 'Bruno' };
    fakeApi(routes({ [ANIMALS]: { data: [{ ...home, status: 'ADOPTED' }, luna] } }));
    show();

    await heading('Adopciones');
    const [first, ...others] = await screen.findAllByRole('article');
    expect(first!.getAttribute('aria-label')).toBe('Luna');
    expect(others.map((each) => each.getAttribute('aria-label'))).toEqual(['Bruno']);
    const [link] = within(screen.getByRole('navigation', { name: 'Panel' })).getAllByRole('link');
    expect(link!.textContent).toContain('Adopciones');
  });

  it('should count what waits and list the intakes with what each one awaits', async () => {
    fakeApi(routes());
    show('tab=intakes');

    await heading('Encontrados');
    const menu = screen.getByRole('navigation', { name: 'Panel' });
    await within(menu).findByRole('link', { name: /Encontrados\s*2/ });
    expect(within(menu).getByRole('link', { name: /Posibles dueños\s*1/ })).toBeTruthy();
    expect(within(menu).getByRole('link', { name: /Traspasos\s*1/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /82 %, por mirar/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Nadie por ahora/ })).toBeTruthy();

    await userEvent.click(screen.getByRole('radio', { name: 'Sin chip' }));
    expect(screen.queryByRole('button', { name: /82 %/ })).toBeNull();
    await userEvent.click(screen.getByRole('radio', { name: 'Cerrados' }));
    expect(screen.getByText('Ninguno en este filtro.')).toBeTruthy();
  });

  it('should show the possible owner of one and close it after asking', async () => {
    const CLOSE = `POST ${base}/sightings/${matched.id}/close`;
    const api = fakeApi(routes({ [CLOSE]: { data: { ...matched, status: 'CLOSED' } } }));
    show(`tab=intakes&intake=${matched.id}`);

    expect((await screen.findAllByRole('article', { name: '¿Es Toby?' })).length).toBeGreaterThan(
      0,
    );
    await userEvent.click(screen.getAllByRole('button', { name: 'Devuelto o ya no está' })[0]!);
    expect(api.of(CLOSE)).toHaveLength(0);
    await userEvent.click(screen.getAllByRole('button', { name: 'Sí, cerrarlo' })[0]!);

    await waitFor(() => expect(api.of(CLOSE)).toHaveLength(1));
  });

  it('should let the shelter reopen one the family gave as found', async () => {
    const matchId = '01890000-0000-7000-8000-0000000000f3';
    const archived = {
      ...intake,
      status: 'ARCHIVED' as const,
      closedAsFound: { matchId },
    };
    const REOPEN = `POST ${base}/sightings/${intake.id}/claims/${matchId}/reject`;
    const api = fakeApi(routes({ [INTAKES]: { data: [archived] }, [REOPEN]: { data: intake } }));
    show(`tab=intakes&intake=${intake.id}`);

    await heading('Encontrados');
    await userEvent.click(screen.getByRole('radio', { name: 'Cerrados' }));
    await userEvent.click(
      (await screen.findAllByRole('button', { name: 'Sigue aquí: reabrirlo' }))[0]!,
    );
    // It takes back a yes, so what that does is said first.
    expect(api.of(REOPEN)).toHaveLength(0);
    expect(screen.getAllByText(/volverá a publicarse en el mapa/).length).toBeGreaterThan(0);
    await userEvent.click(screen.getAllByRole('button', { name: 'Sí, volver a publicarlo' })[0]!);

    await waitFor(() => expect(api.of(REOPEN)).toHaveLength(1));
  });

  it('should offer an intake for adoption and say when the API refuses', async () => {
    const OFFER = `POST ${base}/animals`;
    const api = fakeApi(routes({ [OFFER]: { error: 'SIGHTING_NOT_AVAILABLE', status: 409 } }));
    show(`tab=intakes&intake=${intake.id}`);

    await userEvent.click((await screen.findAllByRole('button', { name: 'Pasar a adopción' }))[0]!);

    await waitFor(() => expect(api.of(OFFER)).toHaveLength(1));
    expect(api.of(OFFER)[0]!.body).toEqual({ sightingId: intake.id });
    expect((await screen.findAllByRole('alert')).some((each) => each.textContent)).toBe(true);
  });

  it('should publish several animals at once, saying once where and when', async () => {
    const api = fakeApi(routes({ [PUBLISH]: { data: intake } }));
    show('tab=intakes&add=1');
    await heading('Añadir encontrados');

    const files = ['a.jpg', 'b.jpg', 'c.jpg', 'broken.jpg'].map(
      (name) => new File(['x'], name, { type: 'image/jpeg' }),
    );
    await userEvent.upload(screen.getByLabelText('Elegir fotos, varias a la vez'), files);
    expect(
      await screen.findByText('Una foto no se ha podido leer. Prueba en JPEG o PNG.'),
    ).toBeTruthy();

    await press('Publicar 3 encontrados');
    expect(screen.getByText('Falta decir si 3 son perro o gato.')).toBeTruthy();
    expect(api.of(PUBLISH)).toHaveLength(0);

    const second = screen.getByRole('group', { name: 'Animal 2' });
    await userEvent.click(within(second).getByRole('radio', { name: 'Gato' }));
    await userEvent.click(within(second).getByRole('button', { name: 'Marrón' }));
    await userEvent.selectOptions(within(second).getByLabelText('Tamaño'), 'SMALL');
    await userEvent.selectOptions(within(second).getByLabelText('Sexo'), 'FEMALE');
    await userEvent.type(within(second).getByLabelText('Chip, si lo lleva'), '941000000000002');
    await userEvent.click(within(second).getByRole('button', { name: 'Más datos' }));
    await userEvent.type(within(second).getByLabelText('Algo que ayude a reconocerlo'), 'Tímida.');
    await userEvent.click(within(second).getByLabelText('La foto puede ser desagradable'));
    await press('Perros');
    await press('Publicar 3 encontrados');

    expect(await screen.findByText('3 encontrados publicados.')).toBeTruthy();
    const calls = api.of(PUBLISH);
    expect(calls).toHaveLength(3);
    expect(new Set(calls.map((call) => call.headers.get('Idempotency-Key'))).size).toBe(3);
    expect(dataOf(calls[0]!)).toMatchObject({
      species: 'DOG',
      location: { ...shelter.location, source: 'ADDRESS' },
      colors: [],
    });
    expect(dataOf(calls[1]!)).toMatchObject({
      species: 'CAT',
      colors: ['BROWN'],
      size: 'SMALL',
      sex: 'FEMALE',
      chipNumber: '941000000000002',
      comment: 'Tímida.',
      sensitive: true,
    });
    expect(dataOf(calls[0]!).occurredAt).toBe(dataOf(calls[2]!).occurredAt);
    expect((calls[0]!.body as FormData).get('photo')).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('should keep the ones that failed and send them again with the same key', async () => {
    const api = fakeApi(
      routes({
        [PUBLISH]: [{ error: 'OUTSIDE_ACTIVE_COUNTRY' }, { data: intake }],
      }),
    );
    show('tab=intakes&add=1');
    await heading('Añadir encontrados');
    await press('Uno sin foto');
    await press('Uno sin foto');
    await press('Perros');

    await userEvent.click(screen.getByRole('radio', { name: 'Ayer' }));
    await press('Publicar 2 encontrados');
    expect(await screen.findByText('1 de 2 publicados')).toBeTruthy();
    await press('Publicar 1 encontrado');
    expect(await screen.findByText('2 encontrados publicados.')).toBeTruthy();

    const [failed, , again] = api.of(PUBLISH);
    expect(again!.headers.get('Idempotency-Key')).toBe(failed!.headers.get('Idempotency-Key'));
  });

  it('should accept or reject a transfer', async () => {
    const ACCEPT = `POST /api/v1/transfers/${transfer.id}/accept`;
    const api = fakeApi(
      routes({
        [ACCEPT]: { data: { ...transfer, status: 'ACCEPTED', resolvedAt: transfer.createdAt } },
      }),
    );
    show('tab=transfers');

    expect(await screen.findByText('Toby: su familia dice que es suyo.')).toBeTruthy();
    await press('Aceptar');

    await waitFor(() => expect(api.of(ACCEPT)).toHaveLength(1));
    expect(api.of(ACCEPT)[0]!.body).toEqual({ version: transfer.version });
  });

  it('should show the animal as it is now when it changed before the yes', async () => {
    const ACCEPT = `POST /api/v1/transfers/${transfer.id}/accept`;
    const now = {
      ...transfer,
      version: 'rewritten',
      sighting: { ...transfer.sighting, comment: 'Escríbeme antes de venir' },
    };
    fakeApi(
      routes({
        [TRANSFERS]: [{ data: [transfer] }, { data: [now] }],
        [ACCEPT]: { error: 'CONTENT_CHANGED', status: 409 },
      }),
    );
    show('tab=transfers');

    await screen.findByText('Toby: su familia dice que es suyo.');
    await press('Aceptar');

    expect(await screen.findByText('Escríbeme antes de venir')).toBeTruthy();
    expect(screen.getByText(/Ha cambiado mientras/)).toBeTruthy();
  });

  it('should record an animal left by somebody who cannot ask', async () => {
    const HANDOVER = `POST ${base}/transfers/handover`;
    const card = {
      type: 'IN_CUSTODY',
      sightingId: intake.id,
      species: 'DOG',
      colors: [],
      breedKey: null,
      size: null,
      photo: null,
      location: intake.location,
      areaLabel: 'Triana',
      occurredAt: intake.occurredAt,
      publishedOn: intake.publishedOn,
      distanceBand: 'LT_1',
    };
    const api = fakeApi(
      routes({
        [TRANSFERS]: { data: [] },
        'GET /api/v1/public/explore': { data: [card] },
        [HANDOVER]: [{ error: 'FINDER_CAN_REQUEST', status: 409 }, { data: transfer }],
      }),
    );
    show('tab=transfers');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Os han traído uno que ya estaba avisado' }),
    );

    await press('Apuntarlo como nuestro');
    expect(screen.getByText('Elige cuál es.')).toBeTruthy();
    await userEvent.click(await screen.findByRole('radio', { name: /Perro/ }));
    await userEvent.type(screen.getByLabelText('Quién lo ha traído'), 'Un vecino');
    await press('Apuntarlo como nuestro');
    await waitFor(() => expect(api.of(HANDOVER)).toHaveLength(1));
    await press('Apuntarlo como nuestro');

    expect(await screen.findByText('Apuntado. Ya sale en vuestros encontrados.')).toBeTruthy();
    expect(api.of(HANDOVER)[1]!.body).toEqual({
      sightingId: intake.id,
      handedOverByNote: 'Un vecino',
    });
  });

  it('should move an adoption along, asking before it cannot be undone', async () => {
    const CODE = `POST ${base}/animals/${luna.id}/transfer-code`;
    const api = fakeApi(
      routes({
        [PATCH_ANIMAL]: [
          { data: { ...luna, status: 'ADOPTION_RESERVED' } },
          { data: { ...luna, status: 'ADOPTED' } },
        ],
        [CODE]: { data: { code: 'ABCDE-23456', link: 'http://localhost:3100/e#a.x' } },
      }),
    );
    show('tab=adoptions');

    await userEvent.click(await screen.findByRole('button', { name: '1 solicitud' }));
    expect(screen.getByText('Tengo patio.')).toBeTruthy();
    await userEvent.click(screen.getByRole('radio', { name: 'Reservado' }));
    await waitFor(() => expect(api.of(PATCH_ANIMAL)).toHaveLength(1));
    await userEvent.click(screen.getByRole('radio', { name: 'Adoptado' }));
    expect(api.of(PATCH_ANIMAL)).toHaveLength(1);
    await press('Sí, Luna está adoptado');

    await userEvent.type(await screen.findByLabelText(/Correo de quien adopta/), 'no');
    await press('Generar el código');
    expect(screen.getByText('Revisa el correo.')).toBeTruthy();
    await userEvent.type(screen.getByLabelText(/Correo de quien adopta/), '@example.test');
    await press('Generar el código');

    expect(await screen.findByText('ABCDE-23456')).toBeTruthy();
    expect(api.of(CODE)[0]!.body).toEqual({ adopterEmail: 'no@example.test' });
  });

  it('should reserve an available animal on the way to adopted', async () => {
    const api = fakeApi(
      routes({
        [PATCH_ANIMAL]: [
          { data: { ...luna, status: 'ADOPTION_RESERVED' } },
          { data: { ...luna, status: 'ADOPTED' } },
        ],
      }),
    );
    show('tab=adoptions');

    await userEvent.click(await screen.findByRole('radio', { name: 'Adoptado' }));
    await press('Sí, Luna está adoptado');

    await screen.findByLabelText(/Correo de quien adopta/);
    expect(api.of(PATCH_ANIMAL).map((call) => call.body)).toEqual([
      { status: 'ADOPTION_RESERVED' },
      { status: 'ADOPTED' },
    ]);
  });

  it('should edit a profile and record an animal that was already there', async () => {
    const CREATE = `POST ${base}/animals`;
    const PHOTO = `POST ${base}/animals/${luna.id}/photos`;
    const FACE = `PATCH ${base}/animals/${luna.id}/photos/${luna.photos[0]!.id}`;
    const api = fakeApi(
      routes({
        [PATCH_ANIMAL]: { data: luna },
        [CREATE]: { data: { ...luna, id: `${luna.id.slice(0, -1)}2`, name: 'Coco' } },
        [PHOTO]: { data: luna.photos[0] },
        [FACE]: { data: luna.photos[0] },
      }),
    );
    show('tab=adoptions');

    await userEvent.click(await screen.findByRole('button', { name: 'Editar la ficha de Luna' }));
    await userEvent.upload(
      screen.getByLabelText('Añadir una foto'),
      new File(['x'], 'a.jpg', { type: 'image/jpeg' }),
    );
    await waitFor(() => expect(api.of(PHOTO)).toHaveLength(1));
    // Where the face is, moved from the keyboard, is saved with the rest.
    screen.getByRole('button', { name: 'Foto de Luna. Toca su cara' }).focus();
    await userEvent.keyboard('{ArrowUp}');
    await press('Guardar los cambios');
    await waitFor(() => expect(api.of(FACE)).toHaveLength(1));
    expect(api.of(FACE)[0]!.body).toEqual({ focal: { x: 0.5, y: 0.23 } });
    expect(api.of(PATCH_ANIMAL)).toHaveLength(1);

    await press('Uno que ya estaba');
    await press('Ponerlo en adopción');
    expect(screen.getByText('Falta decir si es perro o gato.')).toBeTruthy();
    await userEvent.click(screen.getByRole('radio', { name: 'Gato' }));
    await userEvent.type(screen.getByLabelText('Nombre'), 'Coco');
    await userEvent.type(screen.getByLabelText('Edad aproximada'), '5');
    await userEvent.click(screen.getByRole('radio', { name: 'Meses' }));
    await press('Ponerlo en adopción');

    await waitFor(() => expect(api.of(CREATE)).toHaveLength(1));
    expect(api.of(CREATE)[0]!.body).toMatchObject({
      animal: { species: 'CAT', name: 'Coco', approxAgeMonths: 5 },
    });
  });

  it('should invite after a code, and warn before the last one leaves', async () => {
    const MEMBERS = `GET ${base}/members`;
    const INVITE = `POST ${base}/members`;
    const LEAVE = `DELETE ${base}/members/${member.id}`;
    const api = fakeApi(
      routes({
        [MEMBERS]: { data: [member] },
        [INVITE]: [{ error: 'REAUTH_REQUIRED', status: 401 }, { data: { ...member, you: false } }],
        'POST /api/v1/auth/reauth/code': { status: 202, data: {} },
        'POST /api/v1/auth/reauth/verify': { status: 204 },
        [LEAVE]: [{ error: 'LAST_SHELTER_MEMBER', status: 409 }, { status: 204 }],
      }),
    );
    show('tab=members');

    await userEvent.type(await screen.findByLabelText('Su correo'), 'otra@example.test');
    await press('Mandar la invitación');
    await userEvent.click(await screen.findByRole('button', { name: 'Mandadme el código' }));
    await userEvent.type(await screen.findByLabelText('Código de 6 cifras'), '123456');
    expect(await screen.findByText('Invitación enviada a otra@example.test.')).toBeTruthy();
    expect(api.of(INVITE)).toHaveLength(2);

    await press(/^Salir/);
    expect(await screen.findByText(/Eres la única persona/)).toBeTruthy();
    await press('Salir de todas formas');

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/es/account'));
    expect(api.of(LEAVE)[1]!.body).toEqual({ confirmFreeze: true });
  });

  it('should save the public profile, refusing what cannot be published', async () => {
    const PATCH = `PATCH ${base}`;
    const api = fakeApi(routes({ [PATCH]: { data: shelter } }));
    show('tab=profile');

    const email = await screen.findByLabelText('Correos para los «Me interesa»');
    await userEvent.type(email, 'no es un correo');
    await press('Guardar los cambios');
    expect(screen.getByText(/Revisa los correos/)).toBeTruthy();
    expect(api.of(PATCH)).toHaveLength(0);
    await userEvent.clear(email);
    await userEvent.type(email, 'adopciones@example.test');
    await userEvent.click(screen.getByRole('switch', { name: /Avisarnos de posibles dueños/ }));
    await press('Guardar los cambios');

    expect(await screen.findByText('Cambios guardados.')).toBeTruthy();
    expect(api.of(PATCH)[0]!.body).toEqual({
      interestEmails: ['adopciones@example.test'],
      matchEmailsEnabled: false,
    });
  });

  it('should show the public page as it is written, before it is saved', async () => {
    const { status, verification, interestEmails, matchEmailsEnabled, ...fields } = shelter;
    void [status, verification, interestEmails, matchEmailsEnabled];
    const seen = { ...fields, verified: true };
    const api = fakeApi(
      routes({
        [PAGE]: { data: { shelter: seen, sightings: [], animals: [] } },
      }),
    );
    show('tab=profile');

    const page = within(
      await screen.findByRole('region', { name: 'Así queda la ficha', hidden: true }),
    );
    await userEvent.type(screen.getByLabelText('Horario'), 'Sábados');
    await userEvent.type(screen.getByLabelText('Nombre'), ' del sur');
    await press('Añadir una cosa');
    await userEvent.type(screen.getAllByLabelText('Qué es').at(-1)!, 'Mantas');

    expect(page.getByText(`${shelter.name} del sur`)).toBeTruthy();
    expect(page.getByText('Sábados')).toBeTruthy();
    expect(page.getByText('Mantas')).toBeTruthy();
    // An address half written is not shown: the page keeps the one it has.
    await userEvent.clear(screen.getByLabelText('Correo público'));
    await userEvent.type(screen.getByLabelText('Correo público'), 'a medias');
    expect(page.getAllByText(shelter.publicEmail)).toHaveLength(1);
    expect(api.of(`PATCH ${base}`)).toHaveLength(0);
  });

  it('should write what the shelter needs, in order, and send it whole', async () => {
    const PATCH = `PATCH ${base}`;
    const api = fakeApi(routes({ [PATCH]: { data: shelter } }));
    show('tab=profile');
    const titles = () => screen.getAllByLabelText<HTMLInputElement>('Qué es');
    const lines = () => screen.getAllByLabelText('Una línea que lo explique');

    await screen.findByText('Todavía no habéis escrito nada.');
    await press('Añadir una cosa');
    expect(document.activeElement).toBe(titles()[0]);
    await userEvent.type(titles()[0]!, 'Mantas');
    await press('Guardar los cambios');
    expect(api.of(PATCH)).toHaveLength(0);
    expect(screen.getByText('Falta este dato.')).toBeTruthy();

    await userEvent.type(lines()[0]!, 'En invierno.');
    await press('Añadir una cosa');
    await userEvent.type(titles()[1]!, 'Pienso');
    await userEvent.type(lines()[1]!, 'De adulto.');
    await press('Subir la cosa 2');
    expect(titles().map(({ value }) => value)).toEqual(['Pienso', 'Mantas']);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Bajar la cosa 1' }));
    // An empty row says nothing and is not sent.
    await press('Añadir una cosa');
    await press('Guardar los cambios');

    await waitFor(() => expect(api.of(PATCH)).toHaveLength(1));
    expect(api.of(PATCH)[0]!.body).toEqual({
      needs: [
        { title: 'Pienso', detail: 'De adulto.' },
        { title: 'Mantas', detail: 'En invierno.' },
      ],
    });
  });

  it('should take no more than six things, and take them off one by one', async () => {
    const PATCH = `PATCH ${base}`;
    const needs = [1, 2, 3, 4, 5, 6].map((n) => ({ title: `Cosa ${n}`, detail: 'x' }));
    const api = fakeApi(
      routes({ [`GET ${base}`]: { data: { ...shelter, needs } }, [PATCH]: { data: shelter } }),
    );
    show('tab=profile');

    await screen.findByDisplayValue('Cosa 6');
    expect(screen.queryByRole('button', { name: 'Añadir una cosa' })).toBeNull();
    await press('Quitar la cosa 1');
    await press('Bajar la cosa 1');
    expect(screen.getByRole('button', { name: 'Añadir una cosa' })).toBeTruthy();
    await press('Guardar los cambios');

    await waitFor(() => expect(api.of(PATCH)).toHaveLength(1));
    const sent = api.of(PATCH)[0]!.body as { needs: { title: string }[] };
    expect(sent.needs.map(({ title }) => title)).toEqual([
      'Cosa 3',
      'Cosa 2',
      'Cosa 4',
      'Cosa 5',
      'Cosa 6',
    ]);
  });

  it('should send only what was changed, never what is waiting for review', async () => {
    const PATCH = `PATCH ${base}`;
    const pending = {
      ...shelter,
      pendingChange: {
        name: 'Protectora nueva',
        kind: 'SANCTUARY' as const,
        publicEmail: 'otro@example.test',
        publicPhone: null,
        requestedAt: '2026-12-22T10:00:00.000Z',
      },
    };
    const api = fakeApi(routes({ [`GET ${base}`]: { data: pending }, [PATCH]: { data: pending } }));
    show('tab=profile');

    await userEvent.type(await screen.findByLabelText('Horario'), 'Sábados');
    await press('Guardar los cambios');
    await screen.findByText(/^Guardado\./);
    await userEvent.type(screen.getByLabelText('Nombre'), ' del sur');
    await press('Guardar los cambios');

    await waitFor(() => expect(api.of(PATCH)).toHaveLength(2));
    expect(api.of(PATCH).map((call) => call.body)).toEqual([
      { openingHours: 'Sábados' },
      { name: 'Protectora nueva del sur' },
    ]);
  });

  it('should show the possible owners, the confirmed ones last', async () => {
    fakeApi(
      routes({
        [INTAKES]: {
          data: [
            {
              ...matched,
              status: 'CONFIRMED',
              matches: [{ ...matched.matches![0]!, confirmed: true }],
            },
            { ...matched, id: intake.id },
          ],
        },
      }),
    );
    show('tab=owners');

    const articles = await screen.findAllByRole('article');
    expect(articles).toHaveLength(2);
    expect(
      within(articles[0]!)
        .getByRole('link', { name: /Ver el anuncio/ })
        .getAttribute('href'),
    ).toBe('/es/L-7K2QX');
    expect(within(articles[1]!).getByText(/Su familia ha dicho que es suyo/)).toBeTruthy();
  });

  it('should say when the shelter was frozen', async () => {
    fakeApi(routes({ [`GET ${base}`]: { data: { ...shelter, status: 'FROZEN' } } }));
    show();

    expect(await heading('La ficha está congelada')).toBeTruthy();
  });
});

describe('the small rules of the panel', () => {
  it('should filter the intakes', () => {
    const closed = { ...intake, status: 'CLOSED' as const };
    expect(shown([intake, matched, closed], 'all')).toHaveLength(2);
    expect(shown([intake, matched, closed], 'owner')).toEqual([matched]);
    expect(shown([intake, matched, closed], 'chipless')).toEqual([intake]);
    expect(shown([intake, matched, closed], 'closed')).toEqual([closed]);
  });

  it('should read ages in the unit they are written in', () => {
    expect(animalInput({ ...emptyAnimal(), age: '2' }).approxAgeMonths).toBe(24);
    expect(animalInput(emptyAnimal()).approxAgeMonths).toBeNull();
    expect(valuesOfShelterAnimal({ ...luna, approxAgeMonths: 7 })).toMatchObject({
      age: '7',
      ageUnit: 'months',
    });
    expect(valuesOfShelterAnimal(luna)).toMatchObject({ age: '3', neutered: 'yes' });
  });

  it('should take up to five addresses for the notices', () => {
    expect(emailList('a@b.es, c@d.es')).toEqual(['a@b.es', 'c@d.es']);
    expect(emailList('')).toEqual([]);
    expect(emailList('nope')).toBeNull();
    expect(emailList('a@b.es '.repeat(6))).toBeNull();
  });

  it('should answer "it is mine" in two steps and read the answer again', async () => {
    const claimed = {
      ...matched,
      matches: [
        {
          ...matched.matches![0]!,
          claim: { matchId: intake.id, state: 'REQUESTED' as const, chipMatch: true },
        },
      ],
    };
    const ACCEPT = `POST ${base}/sightings/${claimed.id}/claims/${intake.id}/accept`;
    const api = fakeApi(
      routes({ [INTAKES]: { data: [claimed] }, [ACCEPT]: { data: { ...claimed, matches: [] } } }),
    );
    show('tab=owners');

    expect(await screen.findByText('Urgente: ha dado el número de chip entero.')).toBeTruthy();
    // The shelter answers this one: nothing may say the family decides.
    expect(screen.queryByText(/Lo decide su familia/)).toBeNull();
    expect(screen.getByText('Es una pista. Compruébalo en persona.')).toBeTruthy();
    await press('Es suyo');
    expect(api.of(ACCEPT)).toHaveLength(0);
    expect(screen.getByText(/La ficha queda como reclamada/)).toBeTruthy();
    await press('Sí, es suyo');

    await waitFor(() => expect(api.of(ACCEPT)).toHaveLength(1));
    await waitFor(() => expect(api.of(INTAKES).length).toBeGreaterThan(1));
  });

  it('should offer to change an answer already given', async () => {
    const answered = {
      ...matched,
      matches: [
        {
          ...matched.matches![0]!,
          claim: { matchId: intake.id, state: 'ACCEPTED' as const, chipMatch: false },
        },
      ],
    };
    const REJECT = `POST ${base}/sightings/${answered.id}/claims/${intake.id}/reject`;
    const api = fakeApi(
      routes({
        [INTAKES]: { data: [answered] },
        [REJECT]: { error: 'CLAIM_WITHDRAWN', status: 409 },
      }),
    );
    show('tab=owners');

    expect(await screen.findByText(/Habéis confirmado que es Toby/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Es suyo' })).toBeNull();
    await press('Corregir: no es suyo');
    await press('Sí, no es suyo');

    await waitFor(() => expect(api.of(REJECT)).toHaveLength(1));
    await waitFor(() => expect(api.of(INTAKES).length).toBeGreaterThan(1));
  });

  it('should show what waits to be reviewed and let it be taken back', async () => {
    const pending = {
      ...shelter,
      pendingChange: {
        name: 'Protectora nueva',
        kind: 'SANCTUARY' as const,
        publicEmail: shelter.publicEmail,
        publicPhone: null,
        requestedAt: '2026-12-22T10:00:00.000Z',
      },
    };
    const WITHDRAW = `DELETE ${base}/pending-change`;
    const api = fakeApi(
      routes({ [`GET ${base}`]: { data: pending }, [WITHDRAW]: { data: shelter } }),
    );
    show('tab=profile');

    expect(await heading('Cambios pendientes de revisión')).toBeTruthy();
    expect(screen.getByText('Protectora nueva (ahora: Protectora de muestra)')).toBeTruthy();
    expect(screen.getByText('nada (ahora: +34600000000)')).toBeTruthy();
    expect(screen.getByText('Refugio (ahora: Protectora)')).toBeTruthy();
    expect(screen.getByDisplayValue('Protectora nueva')).toBeTruthy();
    await press('Retirar la solicitud');

    await waitFor(() => expect(screen.queryByText('Cambios pendientes de revisión')).toBeNull());
    expect(api.of(WITHDRAW)).toHaveLength(1);
    expect(screen.getByDisplayValue('Protectora de muestra')).toBeTruthy();
  });

  it('should say which addresses the API refuses for adopters', async () => {
    const PATCH = `PATCH ${base}`;
    fakeApi(routes({ [PATCH]: { error: 'VALIDATION_ERROR', status: 400 } }));
    const fake = window.fetch.bind(window);
    vi.stubGlobal('fetch', async (input: URL, init?: RequestInit) => {
      if (init?.method !== 'PATCH') return fake(input, init);
      const details = [{ field: 'interestEmails.0', code: 'not_a_member' }];
      return new Response(
        JSON.stringify({ error: { code: 'VALIDATION_ERROR', message: '', details } }),
        { status: 400 },
      );
    });
    show('tab=profile');

    await userEvent.type(await screen.findByLabelText(/Correos para los/), 'otro@example.test');
    await press('Guardar los cambios');

    expect(await screen.findByText(/Solo correos de miembros o el correo público/)).toBeTruthy();
  });
});

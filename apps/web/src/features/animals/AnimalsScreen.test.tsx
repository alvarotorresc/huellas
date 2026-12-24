import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withPictures, withSlowPictures } from '../../testing/browser';
import { fakeApi } from '../../testing/fake-api';
import { animal, me, photo } from '../../testing/fixtures';
import { router, setQuery } from '../../testing/navigation';
import { renderWithTexts } from '../../testing/render';
import { forgetCheck, signedIn } from '../account/useSession';
import { AnimalsScreen } from './AnimalsScreen';

vi.mock('next/navigation', () => import('../../testing/navigation'));

const LIST = 'GET /api/v1/animals';
const ME = 'GET /api/v1/me';
const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  setQuery('');
  signedIn(me);
  forgetCheck();
  withPictures();
});
afterEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

describe('my animals', () => {
  it('should ask to sign in first', () => {
    localStorage.clear();
    renderWithTexts(<AnimalsScreen />);

    expect(screen.getByLabelText('Tu correo')).toBeTruthy();
  });

  it('should list them with the state of the lost one', async () => {
    fakeApi({ [LIST]: { data: [{ ...animal, status: 'LOST' }] }, [ME]: { data: me } });
    renderWithTexts(<AnimalsScreen />);

    expect(await screen.findByRole('link', { name: /Toby/ })).toBeTruthy();
    expect(screen.getByText('Perdido')).toBeTruthy();
  });

  it('should create one with its photo and open it', async () => {
    setQuery('new=1');
    const api = fakeApi({
      [LIST]: { data: [] },
      [ME]: { data: me },
      'POST /api/v1/animals': { status: 201, data: animal },
      [`POST /api/v1/animals/${animal.id}/photos`]: { status: 201, data: photo },
    });
    renderWithTexts(<AnimalsScreen />);

    await userEvent.click(await screen.findByRole('radio', { name: 'Perro' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Nombre' }), 'Toby');
    await userEvent.upload(
      screen.getByLabelText(/Añadir una foto/),
      new File(['x'], 'toby.jpg', { type: 'image/jpeg' }),
    );
    await screen.findByRole('button', { name: /Foto de Toby/ });
    await press('Guardar la ficha');

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(`/es/animals?id=${animal.id}`));
    expect(api.of('POST /api/v1/animals')[0]!.body).toMatchObject({
      species: 'DOG',
      name: 'Toby',
    });
    const [upload] = api.of(`POST /api/v1/animals/${animal.id}/photos`);
    expect(upload!.headers.get('idempotency-key')).toBeTruthy();
  });

  it('should ask about an animal of theirs, not about one they saw go by', async () => {
    fakeApi({ [LIST]: { data: [] } });
    setQuery('new=1');
    renderWithTexts(<AnimalsScreen />);
    await userEvent.click(await screen.findByRole('radio', { name: 'Mediano' }));
    await userEvent.click(screen.getByRole('button', { name: /Añadir raza/ }));

    expect(screen.getByRole('radio', { name: 'No lo sé' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ninguna' })).toBeTruthy();
    expect(screen.queryByText(/No me fijé|No sabría decir|que viera|movida/)).toBeNull();
  });

  it('should not save while the photo is still being prepared', async () => {
    setQuery('new=1');
    const finish = withSlowPictures();
    const api = fakeApi({
      [LIST]: { data: [] },
      [ME]: { data: me },
      'POST /api/v1/animals': { status: 201, data: animal },
      [`POST /api/v1/animals/${animal.id}/photos`]: { status: 201, data: photo },
    });
    renderWithTexts(<AnimalsScreen />);
    await userEvent.click(await screen.findByRole('radio', { name: 'Perro' }));
    await userEvent.upload(
      screen.getByLabelText(/Añadir una foto/),
      new File(['x'], 'toby.jpg', { type: 'image/jpeg' }),
    );

    await press('Guardar la ficha');
    expect(api.of('POST /api/v1/animals')).toHaveLength(0);

    act(() => finish());
    await screen.findByRole('button', { name: /Foto de/ });
    await press('Guardar la ficha');
    await waitFor(() => expect(api.of(`POST /api/v1/animals/${animal.id}/photos`)).toHaveLength(1));
  });

  it('should say that an animal nobody found came home, after asking', async () => {
    const BACK = `POST /api/v1/animals/${animal.id}/came-back`;
    const api = fakeApi({
      [LIST]: { data: [{ ...animal, status: 'UNRESOLVED' }] },
      [BACK]: { data: { ...animal, status: 'AT_HOME' } },
      [ME]: { data: me },
    });
    setQuery(`id=${animal.id}`);
    renderWithTexts(<AnimalsScreen />);

    await screen.findByRole('heading', { name: 'No llegó a aparecer' });
    await press(/ha vuelto a casa/);
    expect(api.of(BACK)).toHaveLength(0);
    await press('Sí, ha vuelto');

    await waitFor(() => expect(screen.queryByText('No llegó a aparecer')).toBeNull());
    expect(api.of(BACK)).toHaveLength(1);
  });

  it('should ask which animal it is', async () => {
    setQuery('new=1');
    fakeApi({ [LIST]: { data: [] }, [ME]: { data: me } });
    renderWithTexts(<AnimalsScreen />);

    await userEvent.click(await screen.findByRole('button', { name: 'Guardar la ficha' }));

    expect(screen.getByText('Elige perro o gato.')).toBeTruthy();
  });

  it('should delete a profile only after saying what goes', async () => {
    setQuery(`id=${animal.id}`);
    const api = fakeApi({
      [LIST]: { data: [animal] },
      [ME]: { data: me },
      [`DELETE /api/v1/animals/${animal.id}`]: { status: 204 },
    });
    renderWithTexts(<AnimalsScreen />);

    await userEvent.click(await screen.findByRole('button', { name: 'Borrar la ficha' }));
    expect(screen.getByText(/Se borra la ficha de Toby/)).toBeTruthy();
    await press('Sí, borrar la ficha');

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/es/animals'));
    expect(api.of(`DELETE /api/v1/animals/${animal.id}`)).toHaveLength(1);
  });

  it('should not offer to delete while a report is open', async () => {
    setQuery(`id=${animal.id}`);
    const open = {
      id: '01890000-0000-7000-8000-000000000031',
      code: 'L-7K2QX',
      status: 'OPEN' as const,
      lostAt: null,
    };
    fakeApi({ [LIST]: { data: [{ ...animal, reports: [open] }] }, [ME]: { data: me } });
    renderWithTexts(<AnimalsScreen />);

    await userEvent.click(await screen.findByRole('button', { name: 'Borrar la ficha' }));

    expect(screen.getByText(/Ciérralo antes/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Sí, borrar la ficha' })).toBeNull();
  });

  it('should send a failed photo again without adding it twice', async () => {
    setQuery(`id=${animal.id}`);
    const add = `POST /api/v1/animals/${animal.id}/photos`;
    const api = fakeApi({
      [LIST]: { data: [animal] },
      [ME]: { data: me },
      [add]: [
        { error: 'UNSUPPORTED_MEDIA', status: 415 },
        { status: 201, data: photo },
      ],
    });
    renderWithTexts(<AnimalsScreen />);

    await userEvent.upload(
      await screen.findByLabelText(/Añadir una foto/),
      new File(['x'], 'toby.jpg', { type: 'image/jpeg' }),
    );
    await screen.findByText(/La foto no se ha subido/);
    await press('Volver a intentarlo');

    await screen.findByRole('button', { name: 'Quitar esta foto' });
    const [first, second] = api.of(add);
    expect(second!.headers.get('idempotency-key')).toBe(first!.headers.get('idempotency-key'));
  });
});

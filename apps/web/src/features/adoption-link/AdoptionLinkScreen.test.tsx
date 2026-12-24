import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { writeStored } from '../../api/storage';
import { fakeApi } from '../../testing/fake-api';
import { animal, me } from '../../testing/fixtures';
import { renderWithTexts } from '../../testing/render';
import { forgetCheck } from '../account/useSession';
import { AdoptionLinkScreen } from './AdoptionLinkScreen';

const ACCEPT = 'POST /api/v1/animal-transfers/accept';
const ME = 'GET /api/v1/me';
const show = () => renderWithTexts(<AdoptionLinkScreen token="a.ABCDEFGHJK" />);
const press = async (name: string) => userEvent.click(await screen.findByRole('button', { name }));
const signedIn = () => writeStored('session', JSON.stringify({ email: me.email }));

afterEach(() => {
  localStorage.clear();
  forgetCheck();
});

describe('the link of an adoption', () => {
  it('should warn the shelter and ask for the account first', () => {
    show();

    expect(screen.getByText(/este enlace es para quien adopta/i)).toBeTruthy();
    expect(screen.getByLabelText('Tu correo')).toBeTruthy();
  });

  it('should add the profile only after the tap', async () => {
    signedIn();
    const api = fakeApi({ [ME]: { data: me }, [ACCEPT]: { data: animal } });
    show();

    expect(await screen.findByText(`Se añadirá a la cuenta ${me.email}.`)).toBeTruthy();
    expect(api.of(ACCEPT)).toHaveLength(0);
    await press('Añadir la ficha a mi cuenta');

    expect(await screen.findByRole('heading', { name: /ya es tuya/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ver su ficha' }).getAttribute('href')).toBe(
      `/es/animals?id=${animal.id}`,
    );
    expect(api.of(ACCEPT)[0]!.body).toEqual({ token: 'a.ABCDEFGHJK' });
  });

  it('should say when the link has been used or replaced', async () => {
    signedIn();
    fakeApi({ [ME]: { data: me }, [ACCEPT]: { error: 'TRANSFER_CODE_INVALID' } });
    show();

    await press('Añadir la ficha a mi cuenta');

    expect(await screen.findByRole('heading', { name: 'Este enlace ya no sirve' })).toBeTruthy();
    expect(screen.getByText(/Pide a la protectora uno nuevo/)).toBeTruthy();
  });

  it('should keep the button when something else goes wrong', async () => {
    signedIn();
    fakeApi({ [ME]: { data: me }, [ACCEPT]: { error: 'TOO_MANY_REQUESTS', status: 429 } });
    show();

    await press('Añadir la ficha a mi cuenta');

    expect((await screen.findByRole('alert')).textContent).not.toBe('');
    expect(screen.getByRole('button', { name: 'Añadir la ficha a mi cuenta' })).toBeTruthy();
  });
});

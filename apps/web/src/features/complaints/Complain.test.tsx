import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { writeStored } from '../../api/storage';
import { fakeApi } from '../../testing/fake-api';
import { sightingId } from '../../testing/fixtures';
import { renderWithTexts } from '../../testing/render';
import { Complain } from './Complain';

vi.mock('../../api/captcha', () => ({
  solveCaptcha: () => Promise.resolve({ payload: 'solved', expiresAt: Date.now() + 60_000 }),
}));

const SEND = 'POST /api/v1/complaints';
const press = async (name: string) => userEvent.click(await screen.findByRole('button', { name }));

afterEach(() => localStorage.clear());

describe('reporting something', () => {
  it('should ask for a reason and send it with the proof of work', async () => {
    const api = fakeApi({ [SEND]: { status: 202, data: {} } });
    renderWithTexts(<Complain target={{ reportCode: 'H-7K2QX' }} />);

    await press('Denunciar este anuncio');
    await press('Enviar la denuncia');
    expect(screen.getByText('Elige un motivo.')).toBeTruthy();
    expect(api.of(SEND)).toHaveLength(0);
    await userEvent.click(screen.getByRole('radio', { name: 'Estafa' }));
    await userEvent.type(screen.getByLabelText(/Cuéntalo/), 'Pide dinero');
    await press('Enviar la denuncia');

    expect(await screen.findByText('Recibido. Lo vamos a revisar.')).toBeTruthy();
    expect(api.of(SEND)[0]!.body).toEqual({
      reportCode: 'H-7K2QX',
      reason: 'SCAM',
      details: 'Pide dinero',
      captcha: 'solved',
    });
    expect(api.of(SEND)[0]!.headers.get('idempotency-key')).toBeTruthy();
  });

  it('should not ask an account for a proof of work, unless the session ended', async () => {
    writeStored('session', JSON.stringify({ email: 'marta@example.test' }));
    const api = fakeApi({
      [SEND]: [{ error: 'CAPTCHA_REQUIRED' }, { status: 202, data: {} }],
      'GET /api/v1/me': { data: { id: '1', email: 'marta@example.test' } },
    });
    renderWithTexts(<Complain target={{ sightingId }} />);

    await press('Denunciar este aviso');
    await userEvent.click(screen.getByRole('radio', { name: 'Spam' }));
    await press('Enviar la denuncia');

    await screen.findByText('Recibido. Lo vamos a revisar.');
    expect(api.of(SEND).map((call) => (call.body as { captcha?: string }).captcha)).toEqual([
      undefined,
      'solved',
    ]);
  });

  it('should say why it could not be sent and leave the way out', async () => {
    fakeApi({ [SEND]: { error: 'TOO_MANY_REQUESTS', status: 429 } });
    renderWithTexts(<Complain target={{ shelterId: sightingId }} />);

    await press('Denunciar esta protectora');
    await userEvent.click(screen.getByRole('radio', { name: 'Otro' }));
    await press('Enviar la denuncia');

    expect((await screen.findAllByRole('alert')).map((each) => each.textContent)).toContainEqual(
      expect.stringMatching(/\w/),
    );
    await press('Dejarlo');
    expect(screen.getByRole('button', { name: 'Denunciar esta protectora' })).toBeTruthy();
  });
});

import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { fakeApi } from '../../testing/fake-api';
import { ownerReport, reportId } from '../../testing/fixtures';
import { renderWithTexts } from '../../testing/render';
import { Published } from './Published';

vi.mock('next/navigation', () => import('../../testing/navigation'));

const READ = `GET /api/v1/lost-reports/${reportId}`;

describe('a loss that is out', () => {
  it('should say what to do now, and lead to the page, the poster and the sightings', async () => {
    fakeApi({ [READ]: { data: ownerReport } });
    renderWithTexts(<Published id={reportId} />);

    expect(
      await screen.findByRole('heading', { name: 'El anuncio de Toby está publicado' }),
    ).toBeTruthy();
    const hrefOf = (name: string | RegExp) =>
      screen.getByRole('link', { name }).getAttribute('href');
    expect(hrefOf(/^Perdido/)).toBe(`/es/${ownerReport.code}`);
    expect(hrefOf('Ver el cartel')).toBe(`/es/${ownerReport.code}/poster`);
    expect(hrefOf('Ir a los avisos de Toby')).toBe(`/es/mine?report=${reportId}`);
    expect(hrefOf('Dónde buscar a un perro')).toBe('/es/help/first-hour');
    expect(hrefOf('Enviar por WhatsApp')).toMatch(/^https:\/\/wa\.me\//);
  });

  it('should copy the message, or say how to when the browser does not let it', async () => {
    const user = userEvent.setup();
    renderWithTexts(<Published id={reportId} report={ownerReport} />);
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();

    await user.click(screen.getByRole('button', { name: 'Copiar el mensaje' }));
    expect(write.mock.calls[0]![0]).toContain(ownerReport.code);
    expect(screen.getByText('Mensaje copiado.')).toBeTruthy();

    write.mockRejectedValue(new Error('denied'));
    await user.click(screen.getByRole('button', { name: 'Copiar el mensaje' }));
    expect(screen.getByText(/No hemos podido copiarlo/)).toBeTruthy();
  });

  it('should let it be read again when it could not be opened', async () => {
    fakeApi({ [READ]: [{ error: 'NOT_FOUND', status: 404 }, { data: ownerReport }] });
    renderWithTexts(<Published id={reportId} />);

    await userEvent.click(await screen.findByRole('button', { name: 'Volver a intentarlo' }));

    expect(await screen.findByRole('heading', { name: /está publicado/ })).toBeTruthy();
  });
});

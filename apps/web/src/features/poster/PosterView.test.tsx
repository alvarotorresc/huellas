import { appConfig } from '@huellas/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openReport } from '../../testing/fixtures';
import { renderWithTexts } from '../../testing/render';
import { nameSize, PosterView } from './PosterView';
import { qrModules } from './qr';

afterEach(() => vi.unstubAllEnvs());

describe('the poster', () => {
  it('should carry the word, the name, the marks, the place and the way in, never a phone', () => {
    const { container } = renderWithTexts(<PosterView report={openReport} mono={false} />);

    expect(screen.getByRole('heading', { level: 1, name: /El cartel/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Volver al anuncio' }).getAttribute('href')).toBe(
      '/es/L-7K2QX',
    );
    expect(screen.getByRole('img', { name: 'PERDIDO: Toby' })).toBeTruthy();
    expect(screen.getByText(/Cojea de la pata trasera izquierda/)).toBeTruthy();
    expect(screen.getByText(/por Triana/)).toBeTruthy();
    expect(screen.getByText(/entrar en localhost:3100 y escribir este código/)).toBeTruthy();
    expect(screen.getByText('L-7K2QX')).toBeTruthy();
    expect(screen.getByText('Si lo ves, escanea y avisa')).toBeTruthy();
    expect(
      screen.getByRole('img', { name: 'Código QR que lleva a localhost:3100/L-7K2QX' }),
    ).toBeTruthy();
    expect(container.textContent).not.toMatch(/\+34|\d{9}/);
    expect(screen.getByRole('link', { name: 'En color' }).getAttribute('aria-current')).toBe(
      'true',
    );
    expect(screen.getByRole('link', { name: 'En blanco y negro' }).getAttribute('href')).toBe(
      '/es/L-7K2QX/poster?bn=1',
    );
  });

  it('should do without a name, a photo or a place', () => {
    vi.stubEnv('BUILD_TARGET', 'static');
    const report = {
      ...openReport,
      name: null,
      sex: 'FEMALE' as const,
      species: 'CAT' as const,
      areaLabel: null,
      photos: [],
      marksNote: null,
    };
    renderWithTexts(<PosterView report={report} mono />);

    expect(screen.getByRole('img', { name: 'PERDIDA: Gata' })).toBeTruthy();
    expect(screen.getByText('Si la ves, escanea y avisa')).toBeTruthy();
    expect(screen.getByText(/Desde el lunes, 21 de diciembre a las 18:30$/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'En blanco y negro' }).getAttribute('href')).toBe(
      '/es/report/poster?code=L-7K2QX&bn=1',
    );
  });

  it('should print once the photo is there', async () => {
    const print = vi.fn();
    window.print = print;
    HTMLImageElement.prototype.decode = () => Promise.reject(new Error('not loaded'));
    renderWithTexts(<PosterView report={openReport} mono={false} />);

    await userEvent.click(screen.getByRole('button', { name: 'Imprimir' }));

    await waitFor(() => expect(print).toHaveBeenCalled());
  });

  it('should not exist for a report that closed', () => {
    renderWithTexts(
      <PosterView report={{ code: 'L-7K2QX', state: 'CLOSED_FOUND', name: 'Toby' }} mono />,
    );

    expect(screen.getByRole('heading', { name: /ya no tiene cartel/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Imprimir' })).toBeNull();
  });

  it('should be drawn in black alone for a printer without colours', () => {
    const { container } = renderWithTexts(<PosterView report={openReport} mono />);
    const logo = within(container.querySelector<HTMLElement>('[data-poster]')!).getByRole('img', {
      name: appConfig.displayName,
    });

    const inks = [...logo.querySelectorAll('path')].map((path) => path.getAttribute('fill'));
    expect(new Set(inks)).toEqual(new Set(['#000000']));
  });

  it('should set a long name smaller', () => {
    expect(nameSize('Toby')).toBe('large');
    expect(nameSize('Perra perdida')).toBe('medium');
    expect(nameSize('Don Gato de la Esquina')).toBe('small');
  });

  it('should draw a square code', () => {
    const qr = qrModules('https://example.org/L-7K2QX');

    expect(qr.size).toBeGreaterThanOrEqual(21);
    expect(qr.path.startsWith('M0 0h1v1h-1z')).toBe(true);
  });
});

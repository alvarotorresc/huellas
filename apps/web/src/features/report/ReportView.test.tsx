import { WARNING_TEXTS } from '@huellas/shared';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import messages from '../../../messages/es.json';
import { fakeApi } from '../../testing/fake-api';
import { lostCard, openReport, photo, seenCard } from '../../testing/fixtures';
import { setQuery } from '../../testing/navigation';
import { packIsAway, renderWithTexts } from '../../testing/render';
import { PackagedPoster } from '../poster/PackagedPoster';
import { PackagedReport } from './PackagedReport';
import { ReportFailure } from './ReportFailure';
import { NotAvailable, ReportView } from './ReportView';
import { whatsappUrl } from './share';

vi.mock('../../ui/map/MapView', () => import('../../testing/fake-map'));
vi.mock('next/navigation', () => import('../../testing/navigation'));
vi.mock('../../api/captcha', () => ({
  solveCaptcha: () => Promise.resolve({ payload: 'solved', expiresAt: Date.now() + 60_000 }),
}));

const PHONE = 'POST /api/v1/public/lost-reports/L-7K2QX/phone';
const AROUND = 'GET /api/v1/public/explore';
const press = (name: RegExp | string) => userEvent.click(screen.getByRole('button', { name }));

afterEach(() => vi.clearAllMocks());

describe('the public page of an open report', () => {
  it('should tell who is lost, where and since when, and lead to the sighting', () => {
    renderWithTexts(
      <ReportView report={{ ...openReport, photos: [photo, { ...photo, id: '2' }] }} />,
    );

    expect(screen.getByRole('heading', { name: '¿Has visto a Toby?' })).toBeTruthy();
    expect(
      screen.getByText(/Se perdió el lunes, 21 de diciembre a las 18:30 por Triana/),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: /Lo he visto/ }).getAttribute('href')).toBe(
      '/es/sighting?report=L-7K2QX',
    );
    expect(screen.getByRole('link', { name: /tengo conmigo/ }).getAttribute('href')).toBe(
      '/es/sighting?report=L-7K2QX&kind=found',
    );
    expect(screen.getByRole('link', { name: /Imprimir el cartel/ }).getAttribute('href')).toBe(
      '/es/L-7K2QX/poster',
    );
    expect(screen.getByText('Lleva chip. El número termina en 0001')).toBeTruthy();
    expect(screen.getByText('Tamaño').nextElementSibling?.textContent).toBe('Mediano');
    expect(screen.getByRole('link', { name: 'Volver al mapa' }).getAttribute('href')).toBe(
      '/es/explore',
    );
    const whatsapp = screen.getByRole('link', { name: /WhatsApp/ }).getAttribute('href');
    expect(decodeURIComponent(whatsapp!)).toBe(
      'https://wa.me/?text=Toby se ha perdido por Triana. Si lo ves, avisa aquí, sin cuenta: http://localhost:3100/L-7K2QX',
    );
  });

  it('should be readable without scripts, with no control that could not work', () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="es" messages={messages} timeZone="Europe/Madrid">
        <ReportView report={openReport} />
      </NextIntlClientProvider>,
    );

    expect(html).toContain('¿Has visto a Toby?');
    expect(html).toContain('https://wa.me/');
    expect(html).toContain('activar JavaScript');
    expect(html).not.toContain('<button');
  });

  it('should do without a name, a place, photos, a chip or a phone', () => {
    renderWithTexts(
      <ReportView
        report={{
          ...openReport,
          name: null,
          species: 'CAT',
          areaLabel: null,
          photos: [],
          chipLast4: null,
          marksNote: null,
          hasPhone: false,
        }}
      />,
    );

    expect(screen.getByRole('heading', { name: '¿Has visto a este gato?' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Mostrar teléfono' })).toBeNull();
    expect(screen.getByText(/El punto exacto no se publica/)).toBeTruthy();
  });

  it('should show the phone only when asked, with the warning about money', async () => {
    const api = fakeApi({
      [PHONE]: { data: { phone: '+34600000000', scamWarningKey: 'SCAM_WARNING' } },
    });
    renderWithTexts(<ReportView report={openReport} />);
    const main = within(screen.getByRole('main'));
    expect(api.of(PHONE)).toHaveLength(0);
    expect(main.getAllByText(WARNING_TEXTS.es.SCAM_WARNING)).toHaveLength(1);

    await press('Mostrar teléfono');

    const call = await screen.findByRole('link', { name: 'Llamar al 600 000 000' });
    expect(call.getAttribute('href')).toBe('tel:+34600000000');
    expect(api.of(PHONE)[0]!.body).toEqual({ captcha: 'solved' });
    // Said again right beside the number, where it is about to be used.
    expect(main.getAllByText(WARNING_TEXTS.es.SCAM_WARNING)).toHaveLength(2);
  });

  it('should put the photo that is pressed in the place of the large one', async () => {
    const second = { ...photo, id: '2', urls: { ...photo.urls, full: '/other.webp' } };
    renderWithTexts(<ReportView report={{ ...openReport, photos: [photo, second] }} />);
    const large = () => screen.getByRole('img', { name: 'Foto de Toby' }).getAttribute('src');
    expect(large()).not.toContain('/other.webp');

    await press('Foto 2 de 2');

    expect(large()).toContain('/other.webp');
    expect(
      within(screen.getByRole('list', { name: 'Fotos de Toby' })).getAllByRole('button'),
    ).toHaveLength(2);
  });

  it('should show who else is around, but not the same animal again', async () => {
    fakeApi({ [AROUND]: { data: [lostCard, seenCard] } });
    renderWithTexts(<ReportView report={openReport} />);

    const nearby = await screen.findByRole('region', { name: 'Otros animales cerca' });
    expect(within(nearby).getAllByRole('listitem')).toHaveLength(1);
    expect(within(nearby).getByText('Gato visto')).toBeTruthy();
  });

  it.each([
    ['PHONE_NOT_AVAILABLE', /no está disponible ahora/],
    ['BAD_REQUEST', /La petición no es correcta/],
  ])('should say why there is no phone: %s', async (error, text) => {
    fakeApi({ [PHONE]: { error, status: 404 } });
    renderWithTexts(<ReportView report={openReport} />);

    await press('Mostrar teléfono');

    expect(await screen.findByText(text)).toBeTruthy();
  });

  it('should copy the link where there is no share sheet, and say if it cannot', async () => {
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValue(new Error('no'));
    renderWithTexts(<ReportView report={openReport} />);
    Object.assign(navigator, { share: undefined });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });

    await press('Compartir');
    expect(await screen.findByText('Enlace copiado.')).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith('http://localhost:3100/L-7K2QX');
    await press('Compartir');
    expect(await screen.findByText(/No hemos podido copiar/)).toBeTruthy();
  });

  it('should use the share sheet, and take its closing as an answer', async () => {
    const share = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new DOMException('closed', 'AbortError'))
      .mockRejectedValue(new Error('broken'));
    const writeText = vi.fn().mockResolvedValue(undefined);
    renderWithTexts(<ReportView report={openReport} />);
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });

    await press('Compartir');
    await press('Compartir');
    expect(writeText).not.toHaveBeenCalled();
    await press('Compartir');
    expect(await screen.findByText('Enlace copiado.')).toBeTruthy();
    Object.assign(navigator, { share: undefined });
  });
});

describe('the page of a closed report', () => {
  it('should celebrate only the animal that came home', () => {
    const { container } = renderWithTexts(
      <ReportView report={{ code: 'L-7K2QX', state: 'CLOSED_FOUND', name: 'Toby' }} />,
    );

    expect(screen.getByRole('heading', { name: 'Toby ya está en casa' })).toBeTruthy();
    expect(container.querySelector('main [data-pack]')).not.toBeNull();
    expect(screen.queryByRole('link', { name: /Lo he visto/ })).toBeNull();
  });

  it.each([
    [{ code: 'L-7K2QX', state: 'CLOSED_OTHER', name: 'Toby' } as const, /ya no está activo/],
    [{ code: 'L-7K2QX', state: 'CLOSED_FOUND', name: null } as const, /Ya está en casa/],
  ])('should say %o in words alone', (report, title) => {
    renderWithTexts(<ReportView report={report} />);

    expect(screen.getByRole('heading', { name: title })).toBeTruthy();
    expect(packIsAway()).toBe(true);
    expect(within(screen.getByRole('main')).queryByRole('button')).toBeNull();
  });

  it('should say nothing about what is not available', () => {
    renderWithTexts(<NotAvailable />);

    expect(screen.getByRole('heading', { name: 'Este anuncio no está disponible' })).toBeTruthy();
  });

  it('should offer to try again when the page cannot load', async () => {
    const retry = vi.fn();
    renderWithTexts(<ReportFailure onRetry={retry} />);

    await press('Volver a intentarlo');

    expect(retry).toHaveBeenCalled();
    expect(screen.getByText(/Puede ser la conexión/)).toBeTruthy();
  });

  it('should write a WhatsApp message with nothing but the link if need be', () => {
    expect(whatsappUrl({ text: '', url: 'https://a.test' })).toBe(
      'https://wa.me/?text=https%3A%2F%2Fa.test',
    );
  });
});

describe('the pages of the packaged app', () => {
  const REPORT = 'GET /api/v1/public/lost-reports/L-7K2QX';

  it('should read the report named in the address', async () => {
    setQuery('code=L-7K2QX');
    fakeApi({ [REPORT]: { data: openReport } });
    renderWithTexts(<PackagedReport />);

    expect(await screen.findByRole('heading', { name: '¿Has visto a Toby?' })).toBeTruthy();
  });

  it('should answer a neutral page for what is not there', async () => {
    setQuery('code=L-7K2QX');
    fakeApi({ [REPORT]: { error: 'NOT_AVAILABLE', status: 404 } });
    renderWithTexts(<PackagedReport />);

    expect(await screen.findByRole('heading', { name: /no está disponible/ })).toBeTruthy();
  });

  it('should try again after a failure, and print the poster the same way', async () => {
    setQuery('code=L-7K2QX&bn=1');
    fakeApi({ [REPORT]: [{ error: 'BAD_REQUEST' }, { data: openReport }] });
    renderWithTexts(<PackagedPoster />);

    expect(await screen.findByText(/La petición no es correcta/)).toBeTruthy();
    await press('Volver a intentarlo');

    expect(await screen.findByRole('link', { name: 'En blanco y negro' })).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'En blanco y negro' }).getAttribute('aria-current'),
    ).toBe('true');
  });
});

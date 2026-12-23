import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { fakeMaps } from '../../testing/fake-maplibre';
import { fakeFeedback, renderWithTexts } from '../../testing/render';
import messages from './messages.es.json';
import { placeholder } from './placeholders';
import { Showcase } from './Showcase';

vi.mock('maplibre-gl', async () => (await import('../../testing/fake-maplibre')).fakeMaplibre);

const section = (id: string) => within(document.getElementById(id)!);

const renderPage = (feedback = fakeFeedback()) =>
  renderWithTexts(<Showcase />, feedback, { showcase: messages });

describe('sample page', () => {
  it('should not carry photos of real animals', () => {
    expect(placeholder('dog', 0).src).toMatch(/^data:image\/svg\+xml/);
    expect(placeholder('cat', 9).src).toMatch(/^data:image\/svg\+xml/);
  });

  // One walk through the page: it is large to render.
  it('should show every component and let them be tried', async () => {
    const user = userEvent.setup();
    const feedback = fakeFeedback();
    renderPage(feedback);

    await user.click(screen.getByRole('radio', { name: 'Oscuro' }));
    await user.click(screen.getByRole('switch', { name: /Movimiento reducido/ }));
    expect(document.documentElement.dataset).toMatchObject({ theme: 'dark', motion: 'reduced' });
    await user.click(screen.getByRole('radio', { name: 'Sistema' }));
    expect(document.documentElement.dataset.theme).toBeUndefined();

    await user.click(section('decision').getAllByRole('button', { name: 'No aplica' })[0]!);
    await user.click(section('decision').getAllByRole('button', { name: 'Cambiar' })[0]!);

    const toast = section('toast');
    await user.click(toast.getByRole('button', { name: 'Deshacer' }));
    expect(toast.getByText('Deshecho')).toBeDefined();
    await user.click(toast.getByRole('button', { name: 'Cerrar' }));
    await user.click(toast.getByRole('button', { name: 'Enseñar el aviso' }));
    await user.click(toast.getByRole('button', { name: 'Aviso que llega' }));
    expect(feedback.play).toHaveBeenLastCalledWith('held');
    await user.click(toast.getByRole('button', { name: 'Ver' }));

    vi.useFakeTimers({ shouldAdvanceTime: true });
    const retry = () => section('states').getByRole('button', { name: /intentarlo|Publicando/ });
    fireEvent.click(retry());
    expect(retry().getAttribute('aria-busy')).toBe('true');
    act(() => {
      vi.advanceTimersByTime(1200);
    });
    expect(retry().getAttribute('aria-busy')).toBeNull();
    vi.useRealTimers();

    const pack = section('pack');
    await user.click(pack.getByRole('radio', { name: 'Contento' }));
    await user.click(pack.getByRole('button', { name: 'Antena' }));
    await user.click(section('home').getByRole('button', { name: 'Ver el momento' }));
    expect(feedback.play).toHaveBeenLastCalledWith('home');

    await user.click(section('feedback').getByRole('button', { name: 'Sonido: hay un aviso' }));
    await user.click(section('feedback').getByRole('button', { name: 'Vibración: fallo' }));
    expect(feedback.vibrate).toHaveBeenLastCalledWith('error');

    await user.click(section('choices').getByRole('radio', { name: 'Grande' }));
    await user.click(section('blocks').getByRole('switch', { name: /Silencio de noche/ }));
    expect(section('blocks').getByText('Te avisamos a cualquier hora')).toBeDefined();
  }, 30_000);

  it('should try the maps', async () => {
    fakeMaps.length = 0;
    const user = userEvent.setup();
    renderPage();
    await vi.waitFor(() => expect(fakeMaps).toHaveLength(5));
    act(() => fakeMaps.forEach((map) => map.fire('load')));

    const sheet = section('map-sheet');
    await user.click(sheet.getByRole('button', { name: 'Vistos' }));
    expect(sheet.getByRole('region', { name: '1 animales cerca' })).toBeDefined();
    await user.click(sheet.getByRole('button', { name: 'Vistos' }));
    await user.click(
      sheet.getByRole('button', { name: /Perra mediana.*Nala|Nala.*Perra mediana/ }),
    );

    const slider = section('map-area').getByRole('slider');
    fireEvent.change(slider, { target: { value: '3' } });
    expect(section('map-area').getByText('5 km')).toBeDefined();

    const picker = fakeMaps.find((map) => map.options.zoom === 14)!;
    act(() => picker.moveTo([-5.99, 37.39], 14));
    expect(section('map-picker').getByText('Centro de la zona: 37.390, -5.990')).toBeDefined();

    const spain = fakeMaps.find((map) => map.options.zoom === 12)!;
    act(() => spain.moveTo([-3.7, 40.4], 16));
    const groups = section('map-spain').queryAllByRole('button', { name: /en esta zona/ });
    if (groups[0]) await user.click(groups[0]);
  }, 30_000);
});

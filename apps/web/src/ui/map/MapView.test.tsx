import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { behaviour, fakeMaplibre, fakeMaps } from '../../testing/fake-maplibre';
import { renderWithTexts } from '../../testing/render';
import { CANARY_BOUNDS, SPAIN_BOUNDS } from './geometry';
import { MapView, MAX_ZOOM } from './MapView';
import type { MapItem } from './MapView';

vi.mock('maplibre-gl', async () => (await import('../../testing/fake-maplibre')).fakeMaplibre);

const triana = { lat: 37.38, lng: -6 };
const item = (id: string, lat: number, lng: number, status: MapItem['status'] = 'lost') => ({
  id,
  status,
  name: id,
  point: { lat, lng },
  photo: { src: `/${id}.jpg` },
});

// Two almost on the same spot, one apart, one in the Canary Islands.
const items = [
  item('Nala', 37.38, -6),
  item('Misi', 37.3801, -6.0001, 'seen'),
  item('Toby', 37.38, -5.97, 'inCustody'),
  item('Kira', 28.12, -15.44),
];

beforeEach(() => {
  fakeMaps.length = 0;
  behaviour.throwOnCreate = false;
});

async function loadedMap() {
  await vi.waitFor(() => expect(fakeMaps.length).toBeGreaterThan(0));
  const map = fakeMaps.at(-1)!;
  act(() => map.fire('load'));
  return map;
}

const zonesOf = (map: (typeof fakeMaps)[number]) =>
  (map.data.get('zones') as { features: { properties: { selected: boolean } }[] }).features;

const markers = () => screen.queryAllByRole('button', { name: /Zona aproximada|animal/ });

describe('MapView', () => {
  it('should say it is loading and keep the credit of the map always open', async () => {
    renderWithTexts(<MapView label="Cerca" center={triana} zoom={13} />);
    expect(screen.getByRole('status').textContent).toBe('Cargando el mapa');

    const map = await loadedMap();

    expect(map.options.attributionControl).toEqual({ compact: false });
    expect(map.options.locale).toEqual({ 'Map.Title': 'Cerca' });
    expect(fakeMaplibre.setWorkerUrl).toHaveBeenCalledWith(expect.stringContaining('worker'));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('should not let anybody zoom into a zone, except to choose one', async () => {
    renderWithTexts(<MapView label="Cerca" center={triana} zoom={13} />);
    expect((await loadedMap()).options.maxZoom).toBe(14.5);

    renderWithTexts(<MapView label="Elegir" center={triana} zoom={13} onPick={vi.fn()} />);
    await vi.waitFor(() => expect(fakeMaps).toHaveLength(2));
    expect(fakeMaps[1]!.options.maxZoom).toBe(15.5);
  });

  it('should draw photos apart and one number for those that would overlap', async () => {
    renderWithTexts(<MapView label="Cerca" items={items} center={triana} zoom={13} />);
    const map = await loadedMap();

    expect(screen.getByRole('button', { name: '2 animales en esta zona. Acercar' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Encontrado: Toby. Zona aproximada' })).toBeDefined();
    // Kira is off screen. Only who is drawn as a photo gets a zone.
    expect(markers()).toHaveLength(2);
    expect(zonesOf(map)).toHaveLength(1);
    expect(map.data.get('spacers')).toMatchObject({ features: [{}, {}] });
  });

  it('should draw only numbers from far away, even for one animal', async () => {
    renderWithTexts(<MapView label="Cerca" items={items} center={triana} zoom={13} />);
    const map = await loadedMap();

    act(() => map.moveTo([-6, 37.38], 8));

    expect(screen.getByRole('button', { name: '3 animales en esta zona. Acercar' })).toBeDefined();
    expect(screen.queryByRole('button', { name: /Zona aproximada/ })).toBeNull();
    expect(zonesOf(map)).toHaveLength(0);
  });

  it('should show the chosen one with its photo and zone even in a crowd', async () => {
    renderWithTexts(
      <MapView label="Cerca" items={items} center={triana} zoom={13} selectedId="Misi" />,
    );
    const map = await loadedMap();

    const chosen = screen.getByRole('button', { name: 'Visto: Misi. Zona aproximada' });
    expect(chosen.getAttribute('aria-pressed')).toBe('true');
    expect(within(chosen).getByText('+1')).toBeDefined();
    expect(zonesOf(map).map((zone) => zone.properties.selected)).toEqual([false, true]);
  });

  it('should write the hour under a photo of a timeline', async () => {
    renderWithTexts(
      <MapView
        label="Avisos"
        items={[{ ...items[0]!, tag: 'mar 18:30' }]}
        center={triana}
        zoom={13}
      />,
    );
    await loadedMap();

    expect(screen.getByRole('button', { name: /Nala.*mar 18:30/ }).textContent).toContain('18:30');
  });

  it('should choose an animal, or zoom into a group', async () => {
    const onSelect = vi.fn();
    renderWithTexts(
      <MapView label="Cerca" items={items} center={triana} zoom={13} onSelect={onSelect} />,
    );
    const map = await loadedMap();

    await userEvent.click(screen.getByRole('button', { name: /Toby/ }));
    expect(onSelect).toHaveBeenCalledWith('Toby');
    expect(map.easeTo).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: /2 animales/ }));
    expect(map.easeTo).toHaveBeenCalledWith(expect.objectContaining({ zoom: MAX_ZOOM }));
  });

  it('should get close to a lone number so that it can be seen', async () => {
    const onSelect = vi.fn();
    renderWithTexts(
      <MapView label="Cerca" items={[items[2]!]} center={triana} zoom={8} onSelect={onSelect} />,
    );
    const map = await loadedMap();

    await userEvent.click(screen.getByRole('button', { name: '1 animal en esta zona. Acercar' }));

    expect(onSelect).toHaveBeenCalledWith('Toby');
    expect(map.easeTo).toHaveBeenCalledWith(expect.objectContaining({ zoom: 13 }));
  });

  it('should give the list of those that no zoom can separate', async () => {
    const onSelectMany = vi.fn();
    const same = [item('Nala', 37.38, -6), item('Misi', 37.38, -6)];
    renderWithTexts(
      <MapView
        label="Cerca"
        items={same}
        center={triana}
        zoom={14.5}
        onSelectMany={onSelectMany}
      />,
    );
    await loadedMap();

    await userEvent.click(screen.getByRole('button', { name: /2 animales/ }));

    expect(onSelectMany).toHaveBeenCalledWith(['Nala', 'Misi']);
  });

  it('should show the whole of Spain, give the Canary Islands their box and come back', async () => {
    renderWithTexts(<MapView label="Cerca" items={items} center={triana} zoom={13} spain />);
    const map = await loadedMap();

    await userEvent.click(screen.getByRole('button', { name: 'Toda España' }));
    expect(map.fitBounds).toHaveBeenLastCalledWith(SPAIN_BOUNDS, expect.anything());

    await userEvent.click(screen.getByRole('button', { name: /1 animal\. Ir a Canarias/ }));
    expect(map.fitBounds).toHaveBeenLastCalledWith(CANARY_BOUNDS, expect.anything());

    await userEvent.click(screen.getByRole('button', { name: 'Volver a mi zona' }));
    expect(map.easeTo).toHaveBeenLastCalledWith(
      expect.objectContaining({ center: [triana.lng, triana.lat], zoom: 13 }),
    );
    expect(screen.getByRole('button', { name: 'Toda España' })).toBeDefined();
  });

  it('should zoom with buttons, for who does not pinch', async () => {
    renderWithTexts(<MapView label="Cerca" center={triana} zoom={13} />);
    const map = await loadedMap();

    await userEvent.click(screen.getByRole('button', { name: 'Acercar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Alejar' }));

    expect(map.zoomIn).toHaveBeenCalledOnce();
    expect(map.zoomOut).toHaveBeenCalledOnce();
    expect(screen.queryByRole('button', { name: 'Toda España' })).toBeNull();
  });

  it('should report what is under the fixed zone, without a dot in the middle', async () => {
    const onPick = vi.fn();
    const { container } = renderWithTexts(
      <MapView label="Elegir" center={triana} zoom={14} onPick={onPick} />,
    );
    const map = await loadedMap();
    const ring = container.querySelector<HTMLElement>('[class*="picker"]')!;

    // 1000 m across at this zoom and latitude.
    expect(Number.parseFloat(ring.style.width)).toBeCloseTo(264, -1);
    expect(ring.children).toHaveLength(0);

    act(() => map.moveTo([-5.99, 37.39], 14));
    expect(onPick).toHaveBeenLastCalledWith(
      { lat: 37.39, lng: -5.99 },
      { byPerson: false, zoom: expect.any(Number) as number },
    );
  });

  it('should keep the whole alert area in sight', async () => {
    const area = { center: triana, radiusMeters: 2000 };
    renderWithTexts(<MapView label="Alerta" center={triana} zoom={12} area={area} />);
    const map = await loadedMap();

    expect(map.fitBounds).toHaveBeenCalled();
    expect(zonesOf(map)).toHaveLength(1);
  });

  it('should draw again in the theme of the document', async () => {
    renderWithTexts(<MapView label="Cerca" items={items} center={triana} zoom={13} />);
    const first = await loadedMap();

    document.documentElement.dataset.theme = 'dark';
    await vi.waitFor(() => expect(fakeMaps).toHaveLength(2));

    expect(first.removed).toBe(true);
    expect(fakeMaps[1]!.options.style).not.toEqual(first.options.style);
  });

  it('should say it cannot be shown, and try again when asked', async () => {
    behaviour.throwOnCreate = true;
    const { container } = renderWithTexts(<MapView label="Cerca" center={triana} zoom={13} />);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('El mapa no se puede cargar');
    expect(container.querySelector('[data-pack]')).toBeNull();

    behaviour.throwOnCreate = false;
    await userEvent.click(screen.getByRole('button', { name: 'Volver a intentarlo' }));
    await loadedMap();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('should fail when the map data does not arrive, but not for one missing tile', async () => {
    renderWithTexts(<MapView label="Cerca" items={items} center={triana} zoom={13} />);
    await vi.waitFor(() => expect(fakeMaps).toHaveLength(1));
    const map = fakeMaps[0]!;

    act(() => map.fire('error', { sourceId: 'osm', tile: {} }));
    act(() => map.fire('error'));
    expect(screen.queryByRole('alert')).toBeNull();

    act(() => map.fire('error', { sourceId: 'osm' }));
    // MapLibre reports the load all the same.
    act(() => map.fire('load'));
    expect(screen.getByRole('alert').textContent).toContain('El mapa no se puede cargar');
    expect(markers()).toHaveLength(0);
  });

  it('should move where it is asked to, once for each request', async () => {
    const view = (key: string) => (
      <MapView label="Cerca" center={triana} zoom={5} focus={{ key, center: triana, zoom: 14 }} />
    );
    const { rerender } = renderWithTexts(view('a'));
    const map = await loadedMap();
    expect(map.easeTo).toHaveBeenCalledTimes(1);

    rerender(view('a'));
    expect(map.easeTo).toHaveBeenCalledTimes(1);
    rerender(view('b'));
    expect(map.easeTo).toHaveBeenCalledTimes(2);
  });

  it('should not start while it is held back', async () => {
    const view = renderWithTexts(<MapView label="Cerca" center={triana} zoom={13} hold />);
    await act(() => Promise.resolve());

    expect(screen.getByRole('status').textContent).toBe('Cargando el mapa');
    expect(fakeMaps).toHaveLength(0);

    view.rerender(<MapView label="Cerca" center={triana} zoom={13} />);
    await loadedMap();
    expect(fakeMaps).toHaveLength(1);
  });

  it('should be put in its place before it loads anything', async () => {
    const focus = { key: 'spain', bounds: SPAIN_BOUNDS };
    renderWithTexts(
      <MapView label="Cerca" center={triana} zoom={5} focus={focus} bottomInset={200} />,
    );
    await vi.waitFor(() => expect(fakeMaps).toHaveLength(1));
    const map = fakeMaps[0]!;

    // No `load` yet, so no tile has been asked for.
    expect(map.easeTo).toHaveBeenCalledWith(
      expect.objectContaining({ padding: { top: 0, right: 0, bottom: 200, left: 0 } }),
    );
    expect(map.fitBounds).toHaveBeenCalledWith(SPAIN_BOUNDS, { padding: 24, duration: 0 });

    await loadedMap();
    expect(map.fitBounds).toHaveBeenCalledTimes(1);
    expect(map.easeTo).toHaveBeenCalledTimes(1);
  });

  it('should frame the bounds it is asked for', async () => {
    renderWithTexts(
      <MapView
        label="Cerca"
        center={triana}
        zoom={5}
        focus={{ key: 'spain', bounds: SPAIN_BOUNDS }}
      />,
    );
    const map = await loadedMap();

    expect(map.fitBounds).toHaveBeenCalledWith(SPAIN_BOUNDS, expect.anything());
  });

  it('should frame them again in another size, unless it has been moved', async () => {
    const focus = { key: 'spain', bounds: SPAIN_BOUNDS };
    renderWithTexts(<MapView label="Cerca" center={triana} zoom={5} focus={focus} />);
    const map = await loadedMap();

    act(() => map.fire('resize'));
    expect(map.fitBounds).toHaveBeenCalledTimes(2);

    act(() => map.moveTo([-3, 40], 9));
    act(() => map.fire('resize'));
    expect(map.fitBounds).toHaveBeenCalledTimes(2);
  });

  it('should tell what is in sight and whether a person moved it', async () => {
    const onView = vi.fn();
    const onPick = vi.fn();
    renderWithTexts(
      <MapView label="Cerca" center={triana} zoom={13} onView={onView} onPick={onPick} />,
    );
    const map = await loadedMap();

    expect(onView).toHaveBeenLastCalledWith(expect.objectContaining({ center: triana, zoom: 13 }));
    act(() => map.fire('moveend', { originalEvent: new MouseEvent('mouseup') }));
    expect(onPick).toHaveBeenLastCalledWith(triana, { byPerson: true, zoom: 13 });
    act(() => map.fire('moveend'));
    expect(onPick).toHaveBeenLastCalledWith(triana, { byPerson: false, zoom: 13 });
  });

  it('should centre on what is left above whatever covers it', async () => {
    const view = (inset: number) => (
      <MapView label="Cerca" center={triana} zoom={13} bottomInset={inset} />
    );
    const { rerender } = renderWithTexts(view(200));
    const map = await loadedMap();
    expect(map.easeTo).toHaveBeenLastCalledWith(
      expect.objectContaining({ padding: { top: 0, right: 0, bottom: 200, left: 0 } }),
    );

    // Covered almost whole, there is nothing to centre.
    rerender(view(550));
    expect(map.easeTo).toHaveBeenCalledTimes(1);
  });

  it('should draw the species where there is no photo', async () => {
    renderWithTexts(
      <MapView
        label="Cerca"
        center={triana}
        zoom={13}
        items={[
          { id: 'a', name: 'Gato visto', status: 'seen', species: 'CAT', point: triana },
          {
            id: 'b',
            name: 'Perro visto',
            status: 'seen',
            species: 'DOG',
            point: { lat: 37.38, lng: -5.97 },
          },
        ]}
      />,
    );
    await loadedMap();

    const marker = screen.getByRole('button', { name: /Gato visto/ });
    expect(marker.querySelector('img')).toBeNull();
    expect(marker.querySelectorAll('svg').length).toBeGreaterThan(1);
  });

  it('should draw a shelter where it is, from any distance and with no zone', async () => {
    const onSelect = vi.fn();
    const shelters = [
      item('Refugio', 37.38, -6, 'shelter'),
      item('Casa', 37.3801, -6.0001, 'shelter'),
      item('Lejos', 39.4, -3, 'shelter'),
    ];
    renderWithTexts(
      <MapView label="Dónde" items={shelters} center={triana} zoom={6} onSelect={onSelect} />,
    );
    const map = await loadedMap();

    expect(zonesOf(map)).toHaveLength(0);
    expect(
      screen.getByRole('button', { name: '2 protectoras en esta zona. Acercar' }),
    ).toBeDefined();
    await userEvent.click(screen.getByRole('button', { name: 'Lejos' }));
    expect(onSelect).toHaveBeenCalledWith('Lejos');
    // There is nothing to get closer to: it is already drawn where it is.
    expect(map.easeTo).not.toHaveBeenCalled();
  });

  it('should be a picture when it is still', async () => {
    renderWithTexts(<MapView label="Cerca" center={triana} zoom={13} still />);
    const map = await loadedMap();

    expect(map.options.interactive).toBe(false);
    expect(screen.queryByRole('button', { name: 'Acercar' })).toBeNull();
  });
});

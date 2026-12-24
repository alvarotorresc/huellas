import { describe, expect, it } from 'vitest';
import { mapStyle } from './style';

describe.each(['light', 'dark'] as const)('the %s map style', (theme) => {
  const { sources, layers } = mapStyle(theme);
  const ids = layers.map((layer) => layer.id);

  it('should only draw sources it declares', () => {
    for (const layer of layers) {
      if ('source' in layer) expect(sources).toHaveProperty(layer.source);
    }
  });

  it('should draw the zones under every name, so none is crossed out', () => {
    const firstName = layers.findIndex((layer) => layer.type === 'symbol');

    expect(ids.indexOf('zone-line')).toBeLessThan(firstName);
  });

  it('should place the markers before any name, so none ends under a photo', () => {
    // MapLibre places the symbols of the last layer first.
    expect(ids.at(-1)).toBe('spacers');
  });

  it('should not draw buildings', () => {
    expect(
      layers.some((layer) => 'source-layer' in layer && layer['source-layer'] === 'building'),
    ).toBe(false);
  });

  it('should thicken only the chosen zone', () => {
    const line = layers.find((layer) => layer.id === 'zone-line');

    expect(line).toMatchObject({ paint: { 'line-width': ['case', expect.anything(), 4, 2] } });
  });
});

import { describe, expect, it } from 'vitest';
import { publicUrl, routesFor, sightingUrl } from './routes';

describe('routes', () => {
  it('should give each report its own address on the web', () => {
    const routes = routesFor('es', 'server');

    expect(routes.report('H-7K2QX')).toBe('/es/H-7K2QX');
    expect(routes.poster('H-7K2QX')).toBe('/es/H-7K2QX/poster');
    expect(routes.seenReport('H-7K2QX')).toBe('/es/sighting?report=H-7K2QX');
    // The same form, with its first question answered by the entry itself.
    expect([routes.found, routes.seen]).toEqual([
      '/es/sighting?kind=found',
      '/es/sighting?kind=seen',
    ]);
  });

  it('should carry the code in the query inside the app', () => {
    const routes = routesFor('es', 'static');

    expect(routes.report('H-7K2QX')).toBe('/es/report?code=H-7K2QX');
    expect(routes.poster('H-7K2QX')).toBe('/es/report/poster?code=H-7K2QX');
  });

  it('should share the short addresses of the web', () => {
    expect(publicUrl('H-7K2QX')).toBe('http://localhost:3100/H-7K2QX');
    expect(sightingUrl('es', 'abc')).toBe('http://localhost:3100/es/explore?sighting=abc');
  });
});

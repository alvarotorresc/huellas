import { describe, expect, it } from 'vitest';
import { publicUrl, routesFor, sightingUrl } from './routes';

describe('routes', () => {
  it('should give each report its own address on the web', () => {
    const routes = routesFor('es', 'server');

    expect(routes.report('L-7K2QX')).toBe('/es/L-7K2QX');
    expect(routes.poster('L-7K2QX')).toBe('/es/L-7K2QX/poster');
    expect(routes.seenReport('L-7K2QX')).toBe('/es/sighting?report=L-7K2QX');
    // The same form, with its first question answered by the entry itself.
    expect([routes.found, routes.seen]).toEqual([
      '/es/sighting?kind=found',
      '/es/sighting?kind=seen',
    ]);
  });

  it('should carry the code in the query inside the app', () => {
    const routes = routesFor('es', 'static');

    expect(routes.report('L-7K2QX')).toBe('/es/report?code=L-7K2QX');
    expect(routes.poster('L-7K2QX')).toBe('/es/report/poster?code=L-7K2QX');
  });

  it('should share the short addresses of the web', () => {
    expect(publicUrl('L-7K2QX')).toBe('http://localhost:3100/L-7K2QX');
    expect(sightingUrl('es', 'abc')).toBe('http://localhost:3100/es/explore?sighting=abc');
  });
});

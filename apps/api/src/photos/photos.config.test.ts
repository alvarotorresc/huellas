import { describe, expect, it } from 'vitest';
import { parsePhotosConfig } from './photos.config.js';

const production = { PHOTO_DIR: '/var/lib/photos', MEDIA_URL_SECRET: 's'.repeat(32) };

describe('parsePhotosConfig', () => {
  it('should take the folder and the secret', () => {
    expect(parsePhotosConfig(production, 'production')).toEqual({
      directory: '/var/lib/photos',
      urlSecret: 's'.repeat(32),
    });
  });

  it.each([
    ['nothing', {}],
    ['no folder', { MEDIA_URL_SECRET: production.MEDIA_URL_SECRET }],
    ['a short secret', { ...production, MEDIA_URL_SECRET: 'short' }],
  ])('should not start in production with %s', (_case, source) => {
    expect(() => parsePhotosConfig(source, 'production')).toThrow('Invalid environment');
  });

  it('should need nothing on a development machine', () => {
    const first = parsePhotosConfig({ PHOTO_DIR: '', MEDIA_URL_SECRET: '' }, 'development');

    expect(first.directory).toMatch(/photos$/);
    expect(parsePhotosConfig({}, 'development').urlSecret).not.toBe(first.urlSecret);
    expect(parsePhotosConfig({}, 'test').directory).toContain('test-photos');
  });
});

import { describe, expect, it, vi } from 'vitest';
import request from './request';

vi.mock('next-intl/server', () => ({ getRequestConfig: (factory: unknown) => factory }));

const configFor = (locale: string | undefined) =>
  request({ requestLocale: Promise.resolve(locale) });

describe('request configuration', () => {
  it('should load the messages of the requested language', async () => {
    await expect(configFor('es')).resolves.toMatchObject({
      locale: 'es',
      messages: { home: expect.any(Object) as object },
    });
  });

  it.each(['fr', undefined])('should fall back to the default language for %s', async (locale) => {
    await expect(configFor(locale)).resolves.toMatchObject({ locale: 'es' });
  });
});

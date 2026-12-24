import { DEFAULT_LOCALE, isLocale } from '@huellas/shared';
import { getRequestConfig } from 'next-intl/server';

// The locale comes from the route, so no middleware is needed and the same
// code works in the static export.
export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = isLocale(requested) ? requested : DEFAULT_LOCALE;
  const [messages, reading] = (await Promise.all([
    import(`../../messages/${locale}.json`),
    import(`../../messages/${locale}.reading.json`),
  ])) as [
    { default: typeof import('../../messages/es.json') },
    { default: typeof import('../../messages/es.reading.json') },
  ];

  return { locale, messages: { ...messages.default, ...reading.default } };
});

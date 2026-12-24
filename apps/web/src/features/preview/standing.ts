// The two pictures that say the same for everybody, already drawn in `public/share`.
import { appConfig } from '@huellas/shared';
import type { Locale } from '@huellas/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

type Preview = Required<Pick<Metadata, 'openGraph' | 'twitter'>>;

const large = (file: string, alt: string, rest: NonNullable<Metadata['openGraph']>): Preview => ({
  openGraph: {
    siteName: appConfig.displayName,
    locale: 'es_ES',
    type: 'website',
    ...rest,
    images: [{ url: `/share/${file}`, width: 1200, height: 630, type: 'image/jpeg', alt }],
  },
  twitter: { card: 'summary_large_image' },
});

/** For every page that is not about somebody. */
export async function productPreview(
  locale: Locale,
  rest: NonNullable<Metadata['openGraph']> = {},
): Promise<Preview> {
  const t = await getTranslations({ locale, namespace: 'preview' });
  return large('default.jpg', t('general', { brand: appConfig.displayName }), rest);
}

/** For a report closed because the animal came back, whose photo is not public any more. */
export async function homePreview(
  locale: Locale,
  rest: NonNullable<Metadata['openGraph']>,
): Promise<Preview> {
  const t = await getTranslations({ locale, namespace: 'preview' });
  return large('home.jpg', t('home'), rest);
}

import { appConfig } from '@huellas/shared';
import type { Locale } from '@huellas/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { WEB_URL } from '../api/config';
import type { Guide } from '../features/shell/routes';

export async function homeMetadata(locale: Locale): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: 'meta' });
  const brand = appConfig.displayName;

  return {
    metadataBase: new URL(WEB_URL),
    title: t('homeTitle', { brand }),
    description: t('description'),
    alternates: { canonical: `/${locale}` },
    openGraph: { siteName: brand, locale: 'es_ES', type: 'website', url: `/${locale}` },
  };
}

type Screen =
  | 'explore'
  | 'sighting'
  | 'lost'
  | 'manage'
  | 'account'
  | 'animals'
  | 'mine'
  | 'zones'
  | 'saved'
  | 'shelters'
  | 'panel'
  | 'admin'
  | 'about'
  | 'privacy'
  | 'terms';

/** Screens that people use, and that search engines need not list. */
export async function screenMetadata(locale: Locale, screen: Screen): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: 'meta' });

  return {
    metadataBase: new URL(WEB_URL),
    title: t(`${screen}Title`, { brand: appConfig.displayName }),
    description: t('description'),
    robots: screen === 'explore' ? undefined : { index: false },
  };
}

const READING = {
  howItWorks: 'how-it-works',
  help: 'help',
  transparency: 'transparency',
} as const;

/** Pages to read, that search engines should list: each one says what it is about. */
export async function readingMetadata(
  locale: Locale,
  page: keyof typeof READING,
): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: 'meta' });
  const brand = appConfig.displayName;

  return {
    metadataBase: new URL(WEB_URL),
    title: t(`${page}Title`, { brand }),
    description: t(`${page}Description`, { brand }),
    alternates: { canonical: `/${locale}/${READING[page]}` },
  };
}

export async function guideMetadata(locale: Locale, guide: Guide): Promise<Metadata> {
  const meta = await getTranslations({ locale, namespace: 'meta' });
  const help = await getTranslations({ locale, namespace: 'help' });

  return {
    metadataBase: new URL(WEB_URL),
    title: meta('guideTitle', {
      title: help(`guides.${guide}.title`),
      brand: appConfig.displayName,
    }),
    description: help(`guides.${guide}.lead`),
    alternates: { canonical: `/${locale}/help/${guide}` },
  };
}

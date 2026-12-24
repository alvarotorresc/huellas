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
  | 'privacy'
  | 'terms'
  | 'credits';

/** Those among them with something of their own to say about what they are. */
const DESCRIBED: readonly Screen[] = ['privacy', 'terms', 'credits'];

/** Screens that people use, and that search engines need not list. */
export async function screenMetadata(locale: Locale, screen: Screen): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: 'meta' });

  return {
    metadataBase: new URL(WEB_URL),
    title: t(`${screen}Title`, { brand: appConfig.displayName }),
    description: DESCRIBED.includes(screen)
      ? t(`${screen as 'privacy'}Description`)
      : t('description'),
    robots: screen === 'explore' ? undefined : { index: false },
  };
}

/** Its one address, and what a message shows of it when somebody passes it on. */
const addressed = (locale: Locale, path: string, type: 'website' | 'article' = 'website') => ({
  alternates: { canonical: `/${locale}/${path}` },
  openGraph: {
    siteName: appConfig.displayName,
    locale: 'es_ES',
    type,
    url: `/${locale}/${path}`,
  },
});

const READING = {
  howItWorks: 'how-it-works',
  help: 'help',
  transparency: 'transparency',
  about: 'about',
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
    ...addressed(locale, READING[page]),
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
    ...addressed(locale, `help/${guide}`, 'article'),
  };
}

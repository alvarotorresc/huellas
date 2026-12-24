import { isLocale } from '@huellas/shared';
import type { Locale } from '@huellas/shared';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';

export interface LocaleProps {
  params: Promise<{ locale: string }>;
}

/** The language of a page, which also has to be told to the translations. */
export async function localeFrom({ params }: LocaleProps): Promise<Locale> {
  const { locale } = await params;
  if (!isLocale(locale)) {
    notFound();
  }
  setRequestLocale(locale);
  return locale;
}

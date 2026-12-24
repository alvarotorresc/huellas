import { appConfig, DEFAULT_LOCALE } from '@huellas/shared';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { NotFoundView } from '../features/not-found/NotFoundView';
import { Document } from './document';

export { viewport } from './viewport';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations({ locale: DEFAULT_LOCALE, namespace: 'meta' });

  return { title: t('notFoundTitle', { brand: appConfig.displayName }) };
}

// Unknown addresses have no locale in them, so they are answered in the default one.
export default function GlobalNotFound() {
  setRequestLocale(DEFAULT_LOCALE);

  return (
    <Document locale={DEFAULT_LOCALE}>
      <NotFoundView />
    </Document>
  );
}

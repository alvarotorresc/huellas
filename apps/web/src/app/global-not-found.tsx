import { DEFAULT_LOCALE } from '@huellas/shared';
import { setRequestLocale } from 'next-intl/server';
import { NotFoundView } from '../features/not-found/NotFoundView';
import { Document } from './document';

export { viewport } from './viewport';

// Unknown addresses have no locale in them, so they are answered in the default one.
export default function GlobalNotFound() {
  setRequestLocale(DEFAULT_LOCALE);

  return (
    <Document locale={DEFAULT_LOCALE}>
      <NotFoundView />
    </Document>
  );
}

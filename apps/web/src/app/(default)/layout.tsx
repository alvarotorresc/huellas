import { DEFAULT_LOCALE } from '@levy/shared';
import { setRequestLocale } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Document } from '../document';

export { viewport } from '../viewport';

export default function DefaultLayout({ children }: { children: ReactNode }) {
  setRequestLocale(DEFAULT_LOCALE);

  return <Document locale={DEFAULT_LOCALE}>{children}</Document>;
}

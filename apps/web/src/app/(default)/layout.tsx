import { DEFAULT_LOCALE } from '@huellas/shared';
import type { ReactNode } from 'react';
import { Document } from '../document';

export default function DefaultLayout({ children }: { children: ReactNode }) {
  return <Document locale={DEFAULT_LOCALE}>{children}</Document>;
}

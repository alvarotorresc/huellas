import { LOCALES, isLocale } from '@huellas/shared';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { Document } from '../document';

interface Props {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}

// Any other first path segment is a 404.
export const dynamicParams = false;

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) {
    notFound();
  }

  return <Document locale={locale}>{children}</Document>;
}

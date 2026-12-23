import { isLocale } from '@huellas/shared';
import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import showcase from '../../../features/showcase/messages.es.json';
import { Showcase } from '../../../features/showcase/Showcase';

export const metadata: Metadata = {
  title: showcase.title,
  robots: { index: false, follow: false },
};

export default async function ShowcasePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) {
    notFound();
  }
  setRequestLocale(locale);

  return (
    <NextIntlClientProvider locale={locale} messages={{ ...(await getMessages()), showcase }}>
      <Showcase />
    </NextIntlClientProvider>
  );
}

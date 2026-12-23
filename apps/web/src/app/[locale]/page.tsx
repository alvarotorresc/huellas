import { isLocale } from '@huellas/shared';
import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { HomeView } from '../../features/home/HomeView';
import { homeMetadata } from '../../i18n/metadata';

interface Props {
  params: Promise<{ locale: string }>;
}

async function localeOf({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) {
    notFound();
  }
  return locale;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  return homeMetadata(await localeOf(props));
}

export default async function LocalePage(props: Props) {
  setRequestLocale(await localeOf(props));

  return <HomeView />;
}

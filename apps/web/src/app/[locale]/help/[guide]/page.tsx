import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { GuidePage } from '../../../../features/info/GuidePage';
import { GUIDES } from '../../../../features/shell/routes';
import type { Guide } from '../../../../features/shell/routes';
import { guideMetadata } from '../../../../i18n/metadata';
import { localeFrom } from '../../../locale';

interface Props {
  params: Promise<{ locale: string; guide: string }>;
}

// Both builds know every guide beforehand; any other word is a page that is not there.
export const dynamicParams = false;

export const generateStaticParams = () => GUIDES.map((guide) => ({ guide }));

const isGuide = (word: string): word is Guide => (GUIDES as readonly string[]).includes(word);

async function guideFrom({ params }: Props): Promise<Guide> {
  const { guide } = await params;
  return isGuide(guide) ? guide : notFound();
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  return guideMetadata(await localeFrom(props), await guideFrom(props));
}

export default async function Page(props: Props) {
  await localeFrom(props);

  return <GuidePage guide={await guideFrom(props)} />;
}

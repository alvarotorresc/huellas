// What a message shows of a link: the same kind of picture for everything, made for
// what the link is about or, on the rest of the pages, the one of the product.
import { appConfig } from '@huellas/shared';
import type { Locale } from '@huellas/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { WEB_URL } from '../../api/config';
import { screenMetadata } from '../../i18n/metadata';
import { momentText } from '../animal/time';
import { routesFor, sightingUrl } from '../shell/routes';
import { loadSighting } from './load';
import { isLive, picture, sightingWords } from './pictures';

export async function sightingMetadata(locale: Locale, id: string): Promise<Metadata> {
  const plain = await screenMetadata(locale, 'explore');
  // The screen itself says what is wrong; its frame does not depend on this.
  const sighting = await loadSighting(id).catch(() => null);
  if (!sighting || !isLive(sighting)) return { ...plain, robots: { index: false } };

  const t = await getTranslations({ locale, namespace: 'preview' });
  const animal = await getTranslations({ locale, namespace: 'animal' });
  const sex = sighting.sex === 'FEMALE' ? 'female' : 'other';
  const what = animal('unnamed', {
    noun: animal('noun', { species: sighting.species, sex }),
    kind: sighting.inCustody ? 'IN_CUSTODY' : 'SEEN',
    sex,
  });
  const area = sighting.areaLabel;
  const title = area ? t('sightingTitle', { what, area }) : what;
  const description = t('sightingDescription', {
    ...momentText(sighting.occurredAt, sighting.location),
  });
  const address = `${WEB_URL}${routesFor(locale, 'server').explore}/${sighting.id}/image`;

  return {
    ...plain,
    title,
    description,
    robots: { index: false },
    openGraph: {
      title,
      description,
      url: sightingUrl(locale, sighting.id),
      siteName: appConfig.displayName,
      locale: 'es_ES',
      type: 'website',
      images: [await picture(address, await sightingWords(sighting, locale), locale)],
    },
    twitter: { card: 'summary_large_image' },
  };
}

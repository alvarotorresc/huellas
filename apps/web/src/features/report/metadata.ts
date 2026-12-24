// The title, the text and the picture that a message shows of a link.
import { appConfig } from '@huellas/shared';
import type { Locale, PublicLostReport } from '@huellas/shared';
import type { Metadata } from 'next';
import { createTranslator } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { WEB_URL } from '../../api/config';
import { momentText } from '../animal/time';
import { picture, reportWords } from '../preview/pictures';
import { homePreview } from '../preview/standing';
import { publicUrl, routesFor } from '../shell/routes';

export async function reportMetadata(
  locale: Locale,
  report: PublicLostReport | null,
): Promise<Metadata> {
  const messages = await getMessages({ locale });
  const t = createTranslator({ locale, messages, namespace: 'report' });
  const animal = createTranslator({ locale, messages, namespace: 'animal' });
  const brand = appConfig.displayName;
  const hidden = { index: false, follow: false };

  if (!report) return { title: brand, robots: hidden };

  const shared = {
    metadataBase: new URL(WEB_URL),
    alternates: { canonical: publicUrl(report.code) },
  };
  if (report.state !== 'OPEN') {
    const title = report.name ? `${report.name} · ${brand}` : brand;
    const description = t('metaClosed');
    return {
      ...shared,
      title,
      description,
      robots: hidden,
      // Closed for another reason it says nothing, and nobody of the pack is there.
      ...(report.state === 'CLOSED_FOUND' &&
        (await homePreview(locale, { title, description, url: publicUrl(report.code) }))),
    };
  }

  const sex = report.sex === 'FEMALE' ? 'female' : 'other';
  const noun = animal('noun', { species: report.species, sex });
  const name = report.name ?? noun;
  const moment = momentText(report.lostAt, report.location);
  const title = report.areaLabel
    ? t('metaTitle', { name, area: report.areaLabel })
    : t('metaTitleNoArea', { name });
  const line = report.areaLabel
    ? t('lostLine', { ...moment, area: report.areaLabel })
    : t('lostLineNoArea', { ...moment });
  const colors = report.colors.map((color) => animal('color', { color, sex }));
  const summary = [noun, new Intl.ListFormat(locale).format(colors)].filter(Boolean).join(', ');
  const description = t('metaDescription', { summary, line });
  const address = `${WEB_URL}${routesFor(locale, 'server').report(report.code)}/image`;

  return {
    ...shared,
    title,
    description,
    openGraph: {
      title,
      description,
      url: publicUrl(report.code),
      siteName: brand,
      locale: 'es_ES',
      type: 'website',
      images: [await picture(address, await reportWords(report, locale), locale)],
    },
    twitter: { card: 'summary_large_image' },
  };
}

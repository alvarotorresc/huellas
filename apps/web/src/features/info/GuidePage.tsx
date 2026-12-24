import { appConfig } from '@huellas/shared';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { WEB_URL } from '../../api/config';
import { Breadcrumbs } from '../../ui/Breadcrumbs';
import { Card } from '../../ui/Card';
import { Photo } from '../../ui/Photo';
import { GUIDES, useRoutes } from '../shell/routes';
import type { Guide } from '../shell/routes';
import { Shell } from '../shell/Shell';
import styles from './Guide.module.css';
import { GUIDE_LOOKS, GuideBody, useGuideSections } from './guides';
import { JsonLd } from './JsonLd';

export function GuidePage({ guide }: { guide: Guide }) {
  const t = useTranslations('help');
  const guides = useTranslations('guides');
  const locale = useLocale();
  const routes = useRoutes();
  const sections = useGuideSections(guide);
  const title = t(`guides.${guide}.title`);
  const url = `${WEB_URL}${routes.guide(guide)}`;

  return (
    <Shell current="help">
      <div className={styles.page}>
        <Breadcrumbs path={[{ label: t('all'), href: routes.help }]} />
        <div className={styles.columns}>
          <nav className={styles.contents} aria-labelledby="contents-title">
            <h2 id="contents-title">{guides('contents')}</h2>
            <ol>
              {sections.map((section) => (
                <li key={section.id}>
                  <a href={`#${section.id}`}>{section.title}</a>
                </li>
              ))}
            </ol>
          </nav>
          <article className={styles.article}>
            <header>
              <h1>{title}</h1>
              <p>{t(`guides.${guide}.lead`)}</p>
              <small>
                {guides('minutes', { count: guides.raw(`${guide}.minutes`) as number })}
              </small>
            </header>
            <GuideBody guide={guide} />
          </article>
          <aside className={styles.aside}>
            <Photo {...GUIDE_LOOKS[guide].photo} alt="" className={styles.photo} />
            <Card>
              <h2>{guides('others')}</h2>
              <ul>
                {GUIDES.filter((other) => other !== guide).map((other) => (
                  <li key={other}>
                    <Link href={routes.guide(other)}>{t(`guides.${other}.title`)}</Link>
                  </li>
                ))}
              </ul>
            </Card>
          </aside>
        </div>
      </div>
      <JsonLd
        data={{
          '@graph': [
            {
              '@type': 'Article',
              headline: title,
              description: t(`guides.${guide}.lead`),
              inLanguage: locale,
              image: `${WEB_URL}${GUIDE_LOOKS[guide].photo.src}`,
              isAccessibleForFree: true,
              mainEntityOfPage: url,
              isPartOf: { '@type': 'WebSite', name: appConfig.displayName, url: WEB_URL },
            },
            {
              '@type': 'BreadcrumbList',
              itemListElement: [
                { label: t('all'), item: `${WEB_URL}${routes.help}` },
                { label: title, item: url },
              ].map(({ label, item }, index) => ({
                '@type': 'ListItem',
                position: index + 1,
                name: label,
                item,
              })),
            },
          ],
        }}
      />
    </Shell>
  );
}

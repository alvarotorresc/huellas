// The foot of every page: what this is, everything there is, and who the data comes
// from, which the licences ask to be said. Inside the application it is only the last
// part: the rest is in its menu, and a phone does not need it twice.
import { appConfig } from '@huellas/shared';
import {
  Bell,
  Code,
  HouseLine,
  Lifebuoy,
  MapTrifold,
  Megaphone,
  ShieldWarning,
} from '@phosphor-icons/react/dist/ssr';
import type { Icon } from '@phosphor-icons/react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { Wordmark } from '../../ui/brand/Wordmark';
import { useMoneyWarning } from '../../ui/Notice';
import { PackCharacter } from '../../ui/pack/PackCharacter';
import type { Tone } from '../../ui/tone';
import styles from './Footer.module.css';
import { HAPPENING_ICONS } from './place-icons';
import { FOOT_ID, happenings } from './places';
import { useRoutes } from './routes';

const SOURCES = [
  { key: 'osm', href: 'https://www.openstreetmap.org/copyright' },
  { key: 'openfreemap', href: 'https://openfreemap.org' },
  { key: 'ign', href: 'https://www.ign.es' },
  { key: 'cartociudad', href: 'https://www.cartociudad.es' },
] as const;

interface Entry {
  label: string;
  href: string;
  icon?: Icon;
  tone?: Tone;
}

export function Footer({ packaged = process.env.BUILD_TARGET === 'static' }) {
  const t = useTranslations('footer');
  const shell = useTranslations('shell');
  const sources = useTranslations('sources');
  const guides = useTranslations('help.guides');
  const routes = useRoutes();
  const money = useMoneyWarning();

  const columns: { key: 'publish' | 'help' | 'shelters' | 'project'; icon: Icon; to: Entry[] }[] = [
    {
      key: 'publish',
      icon: Megaphone,
      to: [
        ...happenings(routes).map(({ key, ...entry }) => ({
          label: shell(`happened.${key}`),
          icon: HAPPENING_ICONS[key],
          ...entry,
        })),
        { label: t('map'), href: routes.explore, icon: MapTrifold, tone: 'coral' },
        { label: t('zones'), href: routes.zones, icon: Bell, tone: 'coral' },
      ],
    },
    {
      key: 'help',
      icon: Lifebuoy,
      to: [
        { label: shell('place.howItWorks'), href: routes.howItWorks },
        ...(['first-hour', 'found', 'scams', 'posters'] as const).map((guide) => ({
          label: guides(`${guide}.short`),
          href: routes.guide(guide),
        })),
        { label: t('questions'), href: routes.help },
      ],
    },
    {
      key: 'shelters',
      icon: HouseLine,
      to: [
        { label: t('directory'), href: routes.shelters },
        { label: t('adoption'), href: `${routes.shelters}#adoption` },
        { label: guides('shelters.short'), href: routes.guide('shelters') },
      ],
    },
    {
      key: 'project',
      icon: Code,
      to: [
        { label: shell('place.transparency'), href: routes.transparency },
        { label: t('who'), href: routes.transparencyPart('who') },
        { label: t('takingPart'), href: routes.transparencyPart('taking-part') },
        { label: t('code'), href: routes.transparencyPart('code') },
      ],
    },
  ];

  return (
    <footer id={FOOT_ID} className={styles.footer} data-packaged={packaged || undefined}>
      {!packaged && (
        <>
          <div className={styles.pack} aria-hidden="true">
            <PackCharacter character="alleycat" look={[0.8, 0.5]} />
            <PackCharacter character="dachshund" look={[-0.4, 0.6]} />
            <PackCharacter character="mongrel" look={[-0.7, 0.5]} />
          </div>
          <div className={styles.columns}>
            <div className={styles.about}>
              <Link
                href={routes.home}
                className={styles.brand}
                aria-label={shell('homeLink', { brand: appConfig.displayName })}
                translate="no"
              >
                <Wordmark ground="dark" />
              </Link>
              <p>{t('about')}</p>
              <p className={styles.money}>
                <ShieldWarning weight="bold" aria-hidden="true" />
                <strong>{money}</strong>
              </p>
            </div>
            {columns.map(({ key, icon: Title, to }) => (
              <nav key={key} aria-labelledby={`footer-${key}`}>
                <h2 id={`footer-${key}`}>
                  <Title weight="bold" aria-hidden="true" />
                  {t(`columns.${key}`)}
                </h2>
                <ul>
                  {to.map(({ label, href, icon: Glyph, tone }) => (
                    <li key={label}>
                      <Link href={href}>
                        {Glyph && (
                          <span data-tone={tone}>
                            <Glyph weight="bold" aria-hidden="true" />
                          </span>
                        )}
                        {label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
        </>
      )}
      <div className={styles.last}>
        <nav aria-label={sources('pages')}>
          <ul>
            {(['about', 'privacy', 'terms', 'credits'] as const).map((page) => (
              <li key={page}>
                <Link href={routes[page]}>{sources(page, { brand: appConfig.displayName })}</Link>
              </li>
            ))}
          </ul>
        </nav>
        <ul className={styles.data} aria-label={sources('title')}>
          {SOURCES.map(({ key, href }) => (
            <li key={key}>
              <a href={href} rel="noreferrer">
                {sources(key)}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </footer>
  );
}

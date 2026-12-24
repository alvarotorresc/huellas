// The foot of a page: what this web says about itself, and who the data comes
// from, which the licences ask to be said.
import { appConfig } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRoutes } from './routes';
import styles from './Sources.module.css';

const SOURCES = [
  { key: 'osm', href: 'https://www.openstreetmap.org/copyright' },
  { key: 'openfreemap', href: 'https://openfreemap.org' },
  { key: 'ign', href: 'https://www.ign.es' },
  { key: 'cartociudad', href: 'https://www.cartociudad.es' },
] as const;

export function Sources({ promise = false }: { promise?: boolean }) {
  const t = useTranslations('sources');
  const home = useTranslations('home');
  const routes = useRoutes();

  return (
    <footer className={styles.sources}>
      {promise && (
        <p className={styles.promise}>{home('free', { brand: appConfig.displayName })}</p>
      )}
      <nav aria-label={t('pages')}>
        <ul>
          {(['about', 'privacy', 'terms'] as const).map((page) => (
            <li key={page}>
              <Link href={routes[page]}>{t(page)}</Link>
            </li>
          ))}
        </ul>
      </nav>
      <ul className={styles.data} aria-label={t('title')}>
        {SOURCES.map(({ key, href }) => (
          <li key={key}>
            <a href={href} rel="noreferrer">
              {t(key)}
            </a>
          </li>
        ))}
      </ul>
    </footer>
  );
}

// Who the data comes from. The licences ask for it to be said.
import { appConfig } from '@huellas/shared';
import { useTranslations } from 'next-intl';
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

  return (
    <footer className={styles.sources}>
      {promise && (
        <p className={styles.promise}>{home('free', { brand: appConfig.displayName })}</p>
      )}
      <p>{t('title')}</p>
      <ul>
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

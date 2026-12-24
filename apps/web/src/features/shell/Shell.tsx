// The frame of the main screens: the brand above on large screens, the places
// below on phones.
import { appConfig } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Wordmark } from '../../ui/brand/Wordmark';
import { ThemeButton } from '../../ui/ThemeButton';
import { KeepSubscription } from '../notifications/KeepSubscription';
import { useRoutes } from './routes';
import styles from './Shell.module.css';
import { Tabs } from './Tabs';
import type { Place } from './Tabs';

interface Props {
  current?: Place;
  /** The screen fills the window and scrolls inside, like a map. */
  fill?: boolean;
  /** The screen starts with a salmon block, which the header continues. */
  onBlock?: boolean;
  children: ReactNode;
}

export function Shell({ current, fill = false, onBlock = false, children }: Props) {
  const t = useTranslations('shell');
  const routes = useRoutes();
  const links = [
    { key: 'explore', label: t('map'), href: routes.explore },
    { key: 'sighting', label: t('report'), href: routes.sighting },
    { key: 'mine', label: t('myReport'), href: routes.mine },
    { key: 'animals', label: t('animals'), href: routes.animals },
    { key: 'zones', label: t('zones'), href: routes.zones },
    { key: 'shelters', label: t('shelters'), href: routes.shelters },
    { key: 'account', label: t('account'), href: routes.account },
  ];

  return (
    <div className={[styles.shell, fill && styles.fill].filter(Boolean).join(' ')}>
      <KeepSubscription />
      <a href="#content" className={styles.skip}>
        {t('toContent')}
      </a>
      <header className={[styles.header, onBlock && styles.onBlock].filter(Boolean).join(' ')}>
        <Link
          href={routes.home}
          className={styles.brand}
          aria-label={t('homeLink', { brand: appConfig.displayName })}
        >
          <Wordmark />
        </Link>
        <nav className={styles.links}>
          {links.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              aria-current={item.key === current ? 'page' : undefined}
            >
              {item.label}
            </Link>
          ))}
          <ThemeButton />
        </nav>
      </header>
      <main id="content" className={styles.main} tabIndex={-1}>
        {children}
      </main>
      <div className={styles.tabs}>
        <Tabs current={current} />
      </div>
    </div>
  );
}

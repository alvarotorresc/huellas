// The frame of the main screens: the brand above on large screens, the three
// places below on phones.
import { Eye, House, MapTrifold } from '@phosphor-icons/react/dist/ssr';
import { appConfig } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Wordmark } from '../../ui/brand/Wordmark';
import { NavBar } from '../../ui/NavBar';
import { useRoutes } from './routes';
import styles from './Shell.module.css';

interface Props {
  current?: 'home' | 'explore' | 'mine';
  /** The screen fills the window and scrolls inside, like a map. */
  fill?: boolean;
  /** The screen starts with a salmon block, which the header continues. */
  onBlock?: boolean;
  children: ReactNode;
}

export function Shell({ current, fill = false, onBlock = false, children }: Props) {
  const t = useTranslations('shell');
  const routes = useRoutes();
  const items = [
    { key: 'home', label: t('home'), href: routes.home, icon: House },
    { key: 'explore', label: t('map'), href: routes.explore, icon: MapTrifold },
    { key: 'sighting', label: t('report'), href: routes.sighting, icon: Eye },
  ].map((item) => ({ ...item, current: item.key === current }));

  return (
    <div className={[styles.shell, fill && styles.fill].filter(Boolean).join(' ')}>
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
          {items.slice(1).map((item) => (
            <Link key={item.key} href={item.href} aria-current={item.current ? 'page' : undefined}>
              {item.label}
            </Link>
          ))}
        </nav>
      </header>
      <main id="content" className={styles.main} tabIndex={-1}>
        {children}
      </main>
      <div className={styles.tabs}>
        <NavBar items={items} />
      </div>
    </div>
  );
}

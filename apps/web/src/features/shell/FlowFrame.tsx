// One thing at a time: no navigation to wander off with. On a large screen it is
// a column in the middle, under the brand.
import { appConfig } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode, Ref } from 'react';
import { Wordmark } from '../../ui/brand/Wordmark';
import { ThemeButton } from '../../ui/ThemeButton';
import { useRoutes } from './routes';
import styles from './FlowFrame.module.css';

export function FlowFrame({ children, ref }: { children: ReactNode; ref?: Ref<HTMLElement> }) {
  const t = useTranslations('shell');
  const routes = useRoutes();

  return (
    <div className={styles.frame}>
      <header className={styles.header}>
        <Link
          href={routes.home}
          className={styles.brand}
          aria-label={t('homeLink', { brand: appConfig.displayName })}
        >
          <Wordmark />
        </Link>
        <ThemeButton />
      </header>
      <main className={styles.column} ref={ref}>
        {children}
      </main>
    </div>
  );
}

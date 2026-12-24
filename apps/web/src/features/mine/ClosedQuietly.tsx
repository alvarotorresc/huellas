'use client';

// Closed for another reason, which may be the worst one. Still text, and nothing
// else: no drawing, no colour of celebration, no sound, nothing asked.
import type { OwnerLostReport } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRoutes } from '../shell/routes';
import styles from './Mine.module.css';

export function ClosedQuietly({ report }: { report: OwnerLostReport }) {
  const t = useTranslations('mine');
  const routes = useRoutes();
  const name = report.name ?? t('yourAnimal');

  return (
    <>
      <div className={styles.plain}>
        <h1>{t('closedTitle', { name })}</h1>
        <p>{t('closedBody')}</p>
        <p>{t('closedKept')}</p>
      </div>
      <div className={styles.bottom}>
        <Link href={routes.home} className={styles.secondary}>
          {t('toHome')}
        </Link>
      </div>
    </>
  );
}

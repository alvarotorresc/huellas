import { DEFAULT_LOCALE } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { routesFor } from '../shell/routes';
import styles from './NotFound.module.css';

export function NotFoundView() {
  const t = useTranslations('notFound');

  return (
    <main className={styles.page}>
      <h1>{t('title')}</h1>
      <Link href={routesFor(DEFAULT_LOCALE).home}>{t('home')}</Link>
    </main>
  );
}

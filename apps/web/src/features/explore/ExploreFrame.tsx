// What the server draws of the screen: the ground of the map and the list on its
// way, each where it will be.
import { useTranslations } from 'next-intl';
import { LoadingList } from '../../ui/States';
import styles from './Explore.module.css';

/** Beside the map there is room to say where one is. */
export function ExploreTitle() {
  const t = useTranslations('explore');

  return (
    <div className={styles.title}>
      <h1>{t('title')}</h1>
      <p>{t('lead')}</p>
    </div>
  );
}

export function ExploreFrame() {
  const t = useTranslations('explore');

  return (
    <div className={styles.frame}>
      <div className={styles.frameTitle}>
        <ExploreTitle />
      </div>
      <div className={styles.frameList}>
        <LoadingList message={t('searching')} />
      </div>
    </div>
  );
}

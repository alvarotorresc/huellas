// What the server draws of the screen: the ground of the map and the list on its
// way, each where it will be.
import { useTranslations } from 'next-intl';
import { LoadingList } from '../../ui/States';
import styles from './Explore.module.css';

export function ExploreFrame() {
  const t = useTranslations('explore');

  return (
    <div className={styles.frame}>
      <h1 className="visually-hidden">{t('title')}</h1>
      <div className={styles.frameList}>
        <LoadingList message={t('searching')} />
      </div>
    </div>
  );
}

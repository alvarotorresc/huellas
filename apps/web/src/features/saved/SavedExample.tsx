// Two announcements somebody kept: one goes on, and the other ended well. A picture
// of the list, so none of it can be opened.
import { BookmarkSimple } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { ReportCard } from '../../ui/ReportCard';
import { EXAMPLE_PHOTOS } from '../account/examples';
import styles from './Saved.module.css';

export function SavedExample() {
  const t = useTranslations('saved');

  return (
    <div role="img" aria-label={t('example.label')}>
      <div className={styles.example} inert>
        <ReportCard
          status="lost"
          sex="FEMALE"
          name="Nala"
          description={t('example.nala')}
          place={t('example.nalaPlace')}
          time={t('example.nalaWhen')}
          photo={EXAMPLE_PHOTOS.nala}
        />
        <div className={styles.ended}>
          <BookmarkSimple weight="fill" aria-hidden="true" />
          <span>
            <span className={styles.name}>Toby</span>
            <span className={styles.outcome}>{t('outcome.FOUND')}</span>
          </span>
        </div>
      </div>
    </div>
  );
}

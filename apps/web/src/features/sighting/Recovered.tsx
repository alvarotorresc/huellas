// What was half told is back, and there is a way to begin again.
import { FloppyDisk } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { Notice } from '../../ui/Notice';
import styles from './Sighting.module.css';

export function Recovered({ onRestart }: { onRestart: () => void }) {
  const t = useTranslations('flow');

  return (
    <div className={styles.recovered}>
      <Notice icon={FloppyDisk}>
        <p role="status">{t('recovered')}</p>
        <button type="button" onClick={onRestart}>
          {t('restart')}
        </button>
      </Notice>
    </div>
  );
}

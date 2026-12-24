// The whole idea in one drawing: a report, and the people who answer it. It is
// invented, and says so.
import { Clock, MapPin } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { ExampleTag } from '../../ui/ExampleTag';
import { PackCharacter } from '../../ui/pack/PackCharacter';
import { Photo } from '../../ui/Photo';
import { StatusTag } from '../../ui/StatusTag';
import { EXAMPLES } from '../info/examples';
import styles from './ExampleReport.module.css';

const ANSWERS = [
  { key: 'seen', photo: EXAMPLES.tobySeen },
  { key: 'found', photo: EXAMPLES.tobyFound },
] as const;

export function ExampleReport() {
  const t = useTranslations('home.example');

  return (
    <div className={styles.example} data-example>
      <div className={styles.pack} aria-hidden="true">
        <PackCharacter character="mongrel" mood="attentive" look={[-0.9, 0.5]} peek blink />
        <PackCharacter character="alleycat" look={[-0.8, 0.6]} peek peekDelay={110} />
      </div>
      <div className={styles.card}>
        <div className={styles.tag}>
          <ExampleTag />
        </div>
        <div className={styles.report}>
          <Photo {...EXAMPLES.tobyFace} alt={t('photo')} className={styles.photo} priority />
          <div>
            <StatusTag status="lost" />
            <p className={styles.name}>{t('name')}</p>
            <p>{t('what')}</p>
            <p className={styles.fact}>
              <MapPin weight="bold" aria-hidden="true" />
              {t('place')}
            </p>
            <p className={styles.fact}>
              <Clock weight="bold" aria-hidden="true" />
              {t('when')}
            </p>
          </div>
        </div>
        <div className={styles.answers}>
          <p>{t('people')}</p>
          <ul>
            {ANSWERS.map(({ key, photo }) => (
              <li key={key}>
                <Photo {...photo} alt="" className={styles.thumb} />
                <span>
                  <b>{t(key)}</b>
                  {t(`${key}Where`)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

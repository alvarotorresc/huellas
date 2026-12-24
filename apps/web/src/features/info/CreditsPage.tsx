import { useTranslations } from 'next-intl';
import { Photo } from '../../ui/Photo';
import { Section } from '../../ui/Section';
import { Shell } from '../shell/Shell';
import styles from './Credits.module.css';
import { CREDITS } from './examples';
import { useRich } from './rich';

const LICENCE = 'https://creativecommons.org/publicdomain/zero/1.0/deed.es';

export function CreditsPage() {
  const t = useTranslations('credits');
  const rich = useRich();

  return (
    <Shell>
      <Section>
        <h1>{t('title')}</h1>
        <p className={styles.lead}>{t('lead')}</p>
        <ul className={styles.photos}>
          {CREDITS.map(({ key, photo, author, href }) => (
            <li key={key}>
              <Photo {...photo} alt="" className={styles.photo} />
              <p>
                <b>{t(`photos.${key}.shows`)}</b>
                <a href={href} target="_blank" rel="noreferrer noopener">
                  {author}
                </a>
                <a href={LICENCE} target="_blank" rel="noreferrer noopener">
                  {t('licence')}
                </a>
                <small>{t('changes', { changes: t(`photos.${key}.changes`) })}</small>
              </p>
            </li>
          ))}
        </ul>
        <p>{t.rich('rest', rich)}</p>
      </Section>
    </Shell>
  );
}

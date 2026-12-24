import { appConfig } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import { ButtonLink } from '../../ui/Button';
import { HAPPENING_ICONS } from '../shell/place-icons';
import { happenings } from '../shell/places';
import { useRoutes } from '../shell/routes';
import { Shell } from '../shell/Shell';
import styles from './Info.module.css';

export function HowItWorksPage() {
  const t = useTranslations('howItWorks');
  const shell = useTranslations('shell');
  const routes = useRoutes();

  return (
    <Shell current="howItWorks">
      <div className={styles.page}>
        <header className={styles.entry}>
          <h1>{t('title')}</h1>
          <p>{t('lead', { brand: appConfig.displayName })}</p>
        </header>
        <div className={styles.ways}>
          {happenings(routes).map(({ key, href }) => {
            const Icon = HAPPENING_ICONS[key];
            return (
              <ButtonLink
                key={key}
                inline
                href={href}
                variant={key === 'lost' ? 'primary' : 'secondary'}
                icon={<Icon weight="bold" aria-hidden="true" />}
              >
                {shell(`happened.${key}`)}
              </ButtonLink>
            );
          })}
        </div>
      </div>
    </Shell>
  );
}

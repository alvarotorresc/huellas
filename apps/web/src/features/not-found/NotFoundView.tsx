import { DEFAULT_LOCALE } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import { ButtonLink } from '../../ui/Button';
import { PackCharacter } from '../../ui/pack/PackCharacter';
import { routesFor } from '../shell/routes';
import { Shell } from '../shell/Shell';
import styles from './NotFound.module.css';

export function NotFoundView() {
  const t = useTranslations('notFound');
  const routes = routesFor(DEFAULT_LOCALE);

  return (
    <Shell>
      <div className={styles.page}>
        <div className={styles.cat} aria-hidden="true">
          <PackCharacter character="alleycat" look={[0.8, 0.2]} />
        </div>
        <h1>{t('title')}</h1>
        <p>{t('body')}</p>
        <div className={styles.ways}>
          <ButtonLink inline href={routes.explore}>
            {t('map')}
          </ButtonLink>
          <ButtonLink inline variant="secondary" href={routes.home}>
            {t('home')}
          </ButtonLink>
        </div>
      </div>
    </Shell>
  );
}

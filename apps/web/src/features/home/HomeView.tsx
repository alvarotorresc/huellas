// The front door: what happened, the two answers and what is near.
import { Eye, MagnifyingGlass } from '@phosphor-icons/react/dist/ssr';
import { appConfig } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import { BigAction } from '../../ui/BigAction';
import { PackCharacter } from '../../ui/pack/PackCharacter';
import { CodeForm } from '../places/CodeForm';
import { useRoutes } from '../shell/routes';
import { Shell } from '../shell/Shell';
import { Comeback } from './Comeback';
import styles from './Home.module.css';
import { NearbySection } from './NearbySection';

export function HomeView() {
  const t = useTranslations('home');
  const routes = useRoutes();
  const brand = appConfig.displayName;

  return (
    <Shell current="home">
      <div className={styles.hero} data-surface="warm">
        <Comeback />
        <div className={styles.intro}>
          <h1>{t('title')}</h1>
          <p>{t('lead', { brand })}</p>
        </div>
        <div className={styles.stage} aria-hidden="true">
          <PackCharacter character="mongrel" look={[-0.5, 1]} peek blink />
          <PackCharacter character="alleycat" look={[-0.7, 0.9]} peek peekDelay={110} />
        </div>
        <div className={styles.doors}>
          <BigAction
            tone="lost"
            title={t('lostTitle')}
            detail={t('lostDetail')}
            icon={MagnifyingGlass}
            href={routes.lost}
          />
          <BigAction
            tone="found"
            title={t('foundTitle')}
            detail={t('foundDetail')}
            icon={Eye}
            href={routes.sighting}
          />
        </div>
      </div>
      <div className={styles.page}>
        <NearbySection />
        <section className={styles.code} aria-labelledby="code-title">
          <h2 id="code-title">{t('codeTitle')}</h2>
          <CodeForm />
        </section>
      </div>
    </Shell>
  );
}

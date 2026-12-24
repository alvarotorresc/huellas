// The front door: what happened, the two answers and what is near.
import { Eye, MapTrifold, Megaphone, UserCircle } from '@phosphor-icons/react/dist/ssr';
import { appConfig } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { BigAction } from '../../ui/BigAction';
import { Wordmark } from '../../ui/brand/Wordmark';
import { PackCharacter } from '../../ui/pack/PackCharacter';
import { ThemeButton } from '../../ui/ThemeButton';
import { CodeForm } from '../places/CodeForm';
import { useRoutes } from '../shell/routes';
import { Shell } from '../shell/Shell';
import { Sources } from '../shell/Sources';
import { Comeback } from './Comeback';
import styles from './Home.module.css';
import { NearbySection } from './NearbySection';

export function HomeView() {
  const t = useTranslations('home');
  const routes = useRoutes();
  const brand = appConfig.displayName;

  return (
    <Shell current="home" onBlock>
      <div className={styles.hero} data-surface="block">
        <div className={styles.top}>
          <Wordmark className={styles.brand} />
          <span className={styles.links}>
            <ThemeButton />
            <Link href={routes.explore} className={styles.mapLink} aria-label={t('seeMap')}>
              <MapTrifold weight="bold" aria-hidden="true" />
            </Link>
            <Link href={routes.account} className={styles.mapLink} aria-label={t('account')}>
              <UserCircle weight="bold" aria-hidden="true" />
            </Link>
          </span>
        </div>
        <Comeback />
        <div className={styles.intro}>
          <h1>
            <span className={styles.short}>{t('appTitle')}</span>
            <span className={styles.full}>
              <span>{t('title')}</span> <span>{t('titleSeen')}</span>
            </span>
          </h1>
          <p>{t('lead', { brand })}</p>
        </div>
        <div className={styles.stage}>
          <div className={styles.extraPet}>
            <PackCharacter character="waterdog" look={[0.9, 0.8]} />
          </div>
          <div className={styles.pet}>
            <PackCharacter character="podenco" look={[-0.5, 1]} peek blink />
          </div>
          <div className={styles.extraPet}>
            <PackCharacter character="dachshund" stretch={110} look={[0.7, 0.9]} />
          </div>
        </div>
        <div className={styles.doors}>
          <BigAction
            tone="lost"
            title={t('lostTitle')}
            detail={t('lostDetail')}
            icon={Megaphone}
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
        <Sources promise />
      </div>
    </Shell>
  );
}

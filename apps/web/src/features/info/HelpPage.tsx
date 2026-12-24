import {
  Clock,
  HandHeart,
  HouseLine,
  Printer,
  ShieldWarning,
} from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { Breadcrumbs } from '../../ui/Breadcrumbs';
import { IconTile } from '../../ui/IconTile';
import { GUIDES, useRoutes } from '../shell/routes';
import type { Guide } from '../shell/routes';
import { Shell } from '../shell/Shell';
import styles from './Info.module.css';

const LOOKS = {
  'first-hour': { icon: Clock, tone: 'coral' },
  found: { icon: HandHeart, tone: 'blue' },
  scams: { icon: ShieldWarning, tone: 'ruby' },
  posters: { icon: Printer, tone: 'coral' },
  shelters: { icon: HouseLine, tone: 'coral' },
} as const;

export function HelpPage() {
  const t = useTranslations('help');
  const routes = useRoutes();

  return (
    <Shell current="help">
      <div className={styles.page}>
        <header className={styles.entry}>
          <h1>{t('title')}</h1>
          <p>{t('lead')}</p>
        </header>
        <ul className={styles.guides}>
          {GUIDES.map((guide) => (
            <li key={guide}>
              <Link href={routes.guide(guide)}>
                <IconTile {...LOOKS[guide]} />
                <span>
                  <b>{t(`guides.${guide}.title`)}</b>
                  <small>{t(`guides.${guide}.lead`)}</small>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </Shell>
  );
}

export function GuidePage({ guide }: { guide: Guide }) {
  const t = useTranslations('help');
  const routes = useRoutes();

  return (
    <Shell current="help">
      <article className={styles.page}>
        <Breadcrumbs path={[{ label: t('all'), href: routes.help }]} />
        <header className={styles.entry}>
          <h1>{t(`guides.${guide}.title`)}</h1>
          <p>{t(`guides.${guide}.lead`)}</p>
        </header>
      </article>
    </Shell>
  );
}

'use client';

// Everything that belongs to one person, with what each thing is for.
import {
  Bell,
  BookmarkSimple,
  CaretRight,
  HouseLine,
  IdentificationCard,
  Megaphone,
  PawPrint,
  ShieldCheck,
} from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRoutes } from '../shell/routes';
import styles from './Account.module.css';

export function Places({ admin = false }: { admin?: boolean }) {
  const t = useTranslations('account');
  const routes = useRoutes();
  const places = [
    { key: 'mine', href: routes.mine, icon: Megaphone },
    { key: 'animals', href: routes.animals, icon: PawPrint },
    { key: 'zones', href: routes.zones, icon: Bell, tone: 'amber' },
    { key: 'saved', href: routes.saved, icon: BookmarkSimple },
    { key: 'shelters', href: routes.shelters, icon: HouseLine },
    { key: 'panel', href: routes.panel, icon: IdentificationCard },
    ...(admin ? [{ key: 'admin', href: routes.admin, icon: ShieldCheck } as const] : []),
  ] as const;

  return (
    <nav aria-label={t('places')}>
      <ul className={styles.places}>
        {places.map(({ key, href, icon: Icon, ...place }) => (
          <li key={key} data-tone={'tone' in place ? place.tone : 'coral'}>
            <Link href={href}>
              <Icon weight="bold" aria-hidden="true" />
              <span>
                <span className={styles.place}>{t(`place.${key}`)}</span>
                <span className={styles.hint}>{t(`detail.${key}`)}</span>
              </span>
              <CaretRight weight="bold" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

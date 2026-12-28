'use client';

// The head of every page, also inside the forms: where one is, the way to
// everything else and the one thing that is urgent.
import { appConfig } from '@levy/shared';
import { UserCircle } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { Wordmark } from '../../ui/brand/Wordmark';
import { ButtonLink } from '../../ui/Button';
import { ThemeButton } from '../../ui/ThemeButton';
import { useSession } from '../account/useSession';
import { Dropdown } from './Dropdown';
import styles from './Header.module.css';
import { MobileMenu } from './MobileMenu';
import { helpMenu, ownPlaces } from './places';
import type { Place } from './places';
import { useRoutes } from './routes';

const HELP: readonly (Place | undefined)[] = ['help', 'transparency'];

export function Header({ current }: { current?: Place }) {
  const t = useTranslations('shell');
  const routes = useRoutes();
  const session = useSession();
  const signedIn = Boolean(session);
  const shelters = session?.shelters ?? [];
  const own = ownPlaces(routes, shelters.length > 0);
  const plain = [
    { key: 'explore', label: t('map'), href: routes.explore },
    { key: 'howItWorks', label: t('place.howItWorks'), href: routes.howItWorks },
    { key: 'shelters', label: t('shelters'), href: routes.shelters },
  ] as const;

  return (
    <header className={styles.header}>
      <Link
        href={routes.home}
        className={styles.brand}
        aria-label={t('homeLink', { brand: appConfig.displayName })}
        translate="no"
      >
        <Wordmark />
      </Link>
      <nav className={styles.places} aria-label={t('places')}>
        {plain.map(({ key, label, href }) => (
          <Link
            key={key}
            href={href}
            className={styles.place}
            aria-current={key === current ? 'page' : undefined}
          >
            {label}
          </Link>
        ))}
        <Dropdown label={t('help')} href={routes.help} current={HELP.includes(current)}>
          <ul>
            {helpMenu(routes).map(({ key, href }) => (
              <li key={key}>
                <Link href={href}>
                  {t(`helpMenu.${key}.title`)}
                  <small>{t(`helpMenu.${key}.detail`)}</small>
                </Link>
              </li>
            ))}
            <li className={styles.apart}>
              <Link
                href={routes.transparency}
                aria-current={current === 'transparency' ? 'page' : undefined}
              >
                {t('place.transparency')}
                <small>{t('transparencyDetail')}</small>
              </Link>
            </li>
          </ul>
        </Dropdown>
      </nav>
      <div className={styles.end}>
        <ThemeButton />
        <div className={styles.own}>
          <Dropdown
            end
            label={t('account')}
            href={routes.account}
            icon={<UserCircle weight="bold" aria-hidden="true" />}
            current={own.some(({ key }) => key === current)}
          >
            <ul>
              {own.map(({ key, href }) => (
                <li key={key}>
                  <Link href={href} aria-current={key === current ? 'page' : undefined}>
                    {t(key === 'account' && !signedIn ? 'signIn' : `own.${key}.title`)}
                    <small>
                      {key === 'panel'
                        ? shelters.join(', ')
                        : t(key === 'account' && !signedIn ? 'signInDetail' : `own.${key}.detail`)}
                    </small>
                  </Link>
                </li>
              ))}
            </ul>
          </Dropdown>
        </div>
        <ButtonLink href={routes.lost} inline small className={styles.urgent}>
          {t('happened.lost')}
        </ButtonLink>
        <MobileMenu current={current} signedIn={signedIn} runsShelter={shelters.length > 0} />
      </div>
    </header>
  );
}

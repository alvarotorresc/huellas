'use client';

// Everything the header has no room for on a phone: the whole screen, in words, with
// what has happened first.
import { List, X } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { Wordmark } from '../../ui/brand/Wordmark';
import { Button, ButtonLink } from '../../ui/Button';
import styles from './MobileMenu.module.css';
import { FOOT_ID, happenings, learningPlaces, lookingPlaces, ownPlaces } from './places';
import type { Place } from './places';
import { useRoutes } from './routes';
import { useHydrated } from './useHydrated';

interface Props {
  current?: Place;
  signedIn: boolean;
}

export function MobileMenu({ current, signedIn }: Props) {
  const t = useTranslations('shell');
  const common = useTranslations('common');
  const routes = useRoutes();
  const id = useId();
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (open && dialog && !dialog.open) dialog.showModal();
  }, [open]);

  const groups = [
    { key: 'looking', places: lookingPlaces(routes) },
    { key: 'own', places: ownPlaces(routes) },
    { key: 'learning', places: learningPlaces(routes) },
  ] as const;

  // Until the scripts run, the foot of the page has the same places.
  if (!hydrated) {
    return (
      <div className={styles.menu}>
        <ButtonLink
          inline
          small
          variant="secondary"
          icon={<List weight="bold" aria-hidden="true" />}
          href={`#${FOOT_ID}`}
        >
          {t('menu')}
        </ButtonLink>
      </div>
    );
  }

  return (
    <div className={styles.menu}>
      <Button
        inline
        small
        variant="secondary"
        icon={<List weight="bold" aria-hidden="true" />}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {t('menu')}
      </Button>
      {open && (
        <dialog
          ref={dialogRef}
          className={styles.dialog}
          aria-label={t('menu')}
          onClose={() => setOpen(false)}
          onClick={(event) => (event.target as Element).closest('a') && setOpen(false)}
        >
          <div className={styles.head}>
            <span className={styles.brand} translate="no">
              <Wordmark />
            </span>
            <Button
              inline
              small
              variant="secondary"
              icon={<X weight="bold" aria-hidden="true" />}
              onClick={() => setOpen(false)}
            >
              {common('close')}
            </Button>
          </div>
          <nav className={styles.body} aria-label={t('menu')}>
            <h2>{t('whatHappened')}</h2>
            <div className={styles.happenings}>
              {happenings(routes).map(({ key, href, icon: Icon }) => (
                <ButtonLink
                  key={key}
                  href={href}
                  variant={key === 'lost' ? 'primary' : 'secondary'}
                  icon={<Icon weight="bold" aria-hidden="true" />}
                >
                  {t(`happened.${key}`)}
                </ButtonLink>
              ))}
            </div>
            {groups.map(({ key: group, places }) => (
              <section key={group} aria-labelledby={`${id}-${group}`}>
                <h2 id={`${id}-${group}`}>{t(`groups.${group}`)}</h2>
                <ul>
                  {places.map(({ key, href, icon: Icon }) => (
                    <li key={key}>
                      <Link href={href} aria-current={key === current ? 'page' : undefined}>
                        <Icon weight="bold" aria-hidden="true" />
                        {t(key === 'account' && !signedIn ? 'signIn' : `place.${key}`)}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </nav>
        </dialog>
      )}
    </div>
  );
}

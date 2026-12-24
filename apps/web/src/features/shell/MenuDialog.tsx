// Every place of the web, on the whole screen of a phone and in words, with what has
// happened first.
import { X } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useId, useRef } from 'react';
import { Wordmark } from '../../ui/brand/Wordmark';
import { Button, ButtonLink } from '../../ui/Button';
import styles from './MobileMenu.module.css';
import { HAPPENING_ICONS, PLACE_ICONS } from './place-icons';
import { happenings, learningPlaces, lookingPlaces, ownPlaces } from './places';
import type { Place } from './places';
import { useRoutes } from './routes';

interface Props {
  current?: Place;
  signedIn: boolean;
  onClose: () => void;
}

export function MenuDialog({ current, signedIn, onClose }: Props) {
  const t = useTranslations('shell');
  const common = useTranslations('common');
  const routes = useRoutes();
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const groups = [
    { key: 'looking', places: lookingPlaces(routes) },
    { key: 'own', places: ownPlaces(routes) },
    { key: 'learning', places: learningPlaces(routes) },
  ] as const;

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-label={t('menu')}
      onClose={onClose}
      onClick={(event) => (event.target as Element).closest('a') && onClose()}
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
          onClick={onClose}
        >
          {common('close')}
        </Button>
      </div>
      <nav className={styles.body} aria-label={t('menu')}>
        <h2>{t('whatHappened')}</h2>
        <div className={styles.happenings}>
          {happenings(routes).map(({ key, href }) => {
            const Icon = HAPPENING_ICONS[key];
            return (
              <ButtonLink
                key={key}
                href={href}
                variant={key === 'lost' ? 'primary' : 'secondary'}
                icon={<Icon weight="bold" aria-hidden="true" />}
              >
                {t(`happened.${key}`)}
              </ButtonLink>
            );
          })}
        </div>
        {groups.map(({ key: group, places }) => (
          <section key={group} aria-labelledby={`${id}-${group}`}>
            <h2 id={`${id}-${group}`}>{t(`groups.${group}`)}</h2>
            <ul>
              {places.map(({ key, href }) => {
                const Icon = PLACE_ICONS[key];
                return (
                  <li key={key}>
                    <Link href={href} aria-current={key === current ? 'page' : undefined}>
                      <Icon weight="bold" aria-hidden="true" />
                      {t(key === 'account' && !signedIn ? 'signIn' : `place.${key}`)}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </nav>
    </dialog>
  );
}

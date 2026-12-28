'use client';

// The way to everything the header has no room for on a phone.
import { List } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { Button, ButtonLink } from '../../ui/Button';
import styles from './MobileMenu.module.css';
import { FOOT_ID } from './places';
import type { Place } from './places';
import { useHydrated } from './useHydrated';

const loadMenu = () => import('./MenuDialog').then((module) => module.MenuDialog);
const MenuDialog = dynamic(loadMenu, { ssr: false });

interface Props {
  current?: Place;
  signedIn: boolean;
  runsShelter: boolean;
}

export function MobileMenu({ current, signedIn, runsShelter }: Props) {
  const t = useTranslations('shell');
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);

  // It comes on its own, once the page is there: the first download does without it.
  useEffect(() => {
    loadMenu().catch(() => undefined);
  }, []);

  // Without a connection it may not have come: the foot has the same places.
  const show = () =>
    void loadMenu().then(
      () => setOpen(true),
      () => document.getElementById(FOOT_ID)?.scrollIntoView(),
    );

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
        onClick={show}
      >
        {t('menu')}
      </Button>
      {open && (
        <MenuDialog
          current={current}
          signedIn={signedIn}
          runsShelter={runsShelter}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

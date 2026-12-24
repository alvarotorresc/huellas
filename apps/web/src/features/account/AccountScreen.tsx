'use client';

// The account: where the session is open, changing the email and deleting it all.
import {
  Bell,
  BookmarkSimple,
  CaretRight,
  HouseLine,
  IdentificationCard,
  ShieldCheck,
  SignOut,
} from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { fetchMe } from '../../api/account';
import { Block, Question } from '../../ui/Block';
import { Button } from '../../ui/Button';
import { PushPrompt } from '../notifications/PushPrompt';
import { Shell } from '../shell/Shell';
import { useRoutes } from '../shell/routes';
import { useLoad } from '../shell/useLoad';
import { DeleteAccount } from './DeleteAccount';
import { ChangeEmail } from './ChangeEmail';
import { Sessions } from './Sessions';
import { SignIn } from './SignIn';
import { signOut, useSession } from './useSession';
import styles from './Account.module.css';

export function AccountScreen() {
  const t = useTranslations('account');
  const routes = useRoutes();
  const session = useSession();
  const [deleted, setDeleted] = useState(false);
  const [deleting, setDeleting] = useState(false);

  let body;
  if (deleted) {
    body = <p role="status">{t('deleted')}</p>;
  } else if (session === null) {
    body = <SignIn returnTo={routes.account} />;
  } else if (session && deleting) {
    body = <DeleteAccount onCancel={() => setDeleting(false)} onDeleted={() => setDeleted(true)} />;
  } else if (session) {
    body = (
      <>
        <Places />
        <PushPrompt reason="account" />
        <ChangeEmail email={session.email} />
        <Sessions />
        <section className={styles.section}>
          <Button
            variant="secondary"
            icon={<SignOut weight="bold" aria-hidden="true" />}
            onClick={() => void signOut().catch(() => undefined)}
          >
            {t('signOut')}
          </Button>
          <Button variant="text" onClick={() => setDeleting(true)}>
            {t('delete')}
          </Button>
        </section>
      </>
    );
  }

  return (
    <Shell current="account">
      <Block className={styles.header}>
        <Question title={t(deleted ? 'deletedTitle' : deleting ? 'deleteTitle' : 'title')}>
          {session === null && !deleted ? t('why') : undefined}
        </Question>
      </Block>
      <div className={styles.body}>{body}</div>
    </Shell>
  );
}

/** What is not on the bar at the bottom of a phone. */
function Places() {
  const t = useTranslations('account');
  const routes = useRoutes();
  const me = useLoad(fetchMe);
  const places = [
    { key: 'zones', href: routes.zones, icon: Bell },
    { key: 'saved', href: routes.saved, icon: BookmarkSimple },
    { key: 'shelters', href: routes.shelters, icon: HouseLine },
    { key: 'panel', href: routes.panel, icon: IdentificationCard },
    ...(me.data?.isAdmin ? [{ key: 'admin', href: routes.admin, icon: ShieldCheck } as const] : []),
  ] as const;

  return (
    <nav aria-label={t('places')}>
      <ul className={styles.places}>
        {places.map(({ key, href, icon: Icon }) => (
          <li key={key}>
            <Link href={href}>
              <Icon weight="bold" aria-hidden="true" />
              <span>{t(`place.${key}`)}</span>
              <CaretRight weight="bold" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

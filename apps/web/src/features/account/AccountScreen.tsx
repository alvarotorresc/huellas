'use client';

// The account: where the session is open, changing the email and deleting it all.
import { SignOut } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Block, Question } from '../../ui/Block';
import { Button } from '../../ui/Button';
import { PushPrompt } from '../notifications/PushPrompt';
import { Shell } from '../shell/Shell';
import { useRoutes } from '../shell/routes';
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
    <Shell onBlock>
      <Block className={styles.header}>
        <Question title={t(deleted ? 'deletedTitle' : deleting ? 'deleteTitle' : 'title')}>
          {session === null && !deleted ? t('why') : undefined}
        </Question>
      </Block>
      <div className={styles.body}>{body}</div>
    </Shell>
  );
}

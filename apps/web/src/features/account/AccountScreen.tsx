'use client';

// The account: where the session is open, changing the email and deleting it all.
import { CheckCircle, SignOut, Trash, XCircle } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { fetchMe } from '../../api/account';
import { Button } from '../../ui/Button';
import { PageHead } from '../../ui/PageHead';
import { PushPrompt } from '../notifications/PushPrompt';
import { Shell } from '../shell/Shell';
import { useRoutes } from '../shell/routes';
import { useLoad } from '../shell/useLoad';
import { DeleteAccount } from './DeleteAccount';
import { ChangeEmail } from './ChangeEmail';
import { News } from './News';
import { Places } from './Places';
import { Sessions } from './Sessions';
import { SignedOut } from './SignedOut';
import { SignIn } from './SignIn';
import { signOut, useSession } from './useSession';
import styles from './Account.module.css';

export function AccountScreen() {
  const t = useTranslations('account');
  const routes = useRoutes();
  const session = useSession();
  const [deleted, setDeleted] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const me = useLoad(session ? fetchMe : null);

  if (session === null && !deleted) {
    return (
      <Shell current="account">
        <SignedOut
          title={t('enterTitle')}
          lead={t('why')}
          example={
            <>
              <Places />
              <p className={styles.try}>{t('tryPlaces')}</p>
            </>
          }
          lively
          gains={{
            title: t('gainsTitle'),
            items: [
              { icon: CheckCircle, tone: 'green', text: t('gains.needed') },
              { icon: XCircle, tone: 'ruby', text: t('gains.free') },
              { icon: Trash, text: t('gains.erase') },
            ],
          }}
          steps={[t('steps.email'), t('steps.code'), t('steps.enter')]}
        >
          <SignIn returnTo={routes.account} note={t('emailNote')} />
        </SignedOut>
      </Shell>
    );
  }

  let body;
  if (deleted) {
    body = <p role="status">{t('deleted')}</p>;
  } else if (session && deleting) {
    body = <DeleteAccount onCancel={() => setDeleting(false)} onDeleted={() => setDeleted(true)} />;
  } else if (session) {
    body = (
      <div className={styles.columns}>
        <Places admin={me.data?.isAdmin} />
        <PushPrompt reason="account" />
        <ChangeEmail email={session.email} />
        {me.data && <News initial={me.data.preferences} />}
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
      </div>
    );
  }

  return (
    <Shell current="account">
      <PageHead title={t(deleted ? 'deletedTitle' : deleting ? 'deleteTitle' : 'title')} />
      <div className={styles.body}>{body}</div>
    </Shell>
  );
}

'use client';

// The administration, which is one person and very often a phone: the queue with
// the gravest first, and every decision in two steps that say what will happen.
import { CASE_KINDS } from '@huellas/shared';
import type { CaseKind } from '@huellas/shared';
import { appConfig } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { fetchMe } from '../../api/account';
import { Wordmark } from '../../ui/brand/Wordmark';
import { ErrorState, LoadingList } from '../../ui/States';
import { SignIn } from '../account/SignIn';
import { useSession } from '../account/useSession';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';
import styles from './Admin.module.css';
import { AuditLog } from './AuditLog';
import { CaseScreen } from './CaseScreen';
import { Metrics } from './Metrics';
import { Queue } from './Queue';
import { Switches } from './Switches';
import { Verifications } from './Verifications';

const VIEWS = ['queue', 'verifications', 'switches', 'metrics', 'log'] as const;
type View = (typeof VIEWS)[number];

export function AdminScreen() {
  const t = useTranslations('admin');
  const routes = useRoutes();
  const router = useRouter();
  const params = useSearchParams();
  const session = useSession();
  const errorText = useErrorText();
  const me = useLoad(session ? fetchMe : null);
  /** What was just done, said on the screen it goes back to. */
  const [done, setDone] = useState<string>();

  const view: View = VIEWS.find((each) => each === params.get('view')) ?? 'queue';
  const kind = CASE_KINDS.find((each) => each === params.get('kind'));
  const id = params.get('id');
  const open = params.get('view') === 'case' && kind && id ? { kind, id } : null;
  const to = (next: View) => `${routes.admin}?view=${next}`;
  const caseAt = (next: { kind: CaseKind; id: string }) =>
    `${routes.admin}?view=case&kind=${next.kind}&id=${next.id}`;

  const finish = (message: string) => {
    setDone(message);
    router.push(routes.admin);
    window.scrollTo(0, 0);
  };

  let body;
  if (session === null) {
    body = (
      <>
        <h1>{t('title')}</h1>
        <SignIn returnTo={routes.admin} />
      </>
    );
  } else if (me.data && !me.data.isAdmin) {
    body = (
      <>
        <h1>{t('noneTitle')}</h1>
        <p>{t('none')}</p>
        <Link href={routes.home} className={styles.link}>
          {t('home')}
        </Link>
      </>
    );
  } else if (me.error !== undefined && !me.data) {
    body = (
      <ErrorState
        title={t('failed')}
        body={errorText(me.error)}
        retryLabel={t('retry')}
        onRetry={me.reload}
      />
    );
  } else if (!me.data) {
    body = <LoadingList message={t('loading')} count={2} />;
  } else if (open) {
    body = <CaseScreen key={`${open.kind}-${open.id}`} {...open} onDone={finish} />;
  } else if (view === 'verifications') {
    body = <Verifications />;
  } else if (view === 'switches') {
    body = <Switches />;
  } else if (view === 'metrics') {
    body = <Metrics />;
  } else if (view === 'log') {
    body = <AuditLog caseAt={caseAt} />;
  } else {
    body = <Queue done={done} caseAt={caseAt} verifications={to('verifications')} />;
  }

  return (
    <div className={styles.frame}>
      <a href="#content" className={styles.skip}>
        {t('toContent')}
      </a>
      <header className={styles.header}>
        <Link
          href={routes.home}
          className={styles.brand}
          aria-label={t('homeLink', { brand: appConfig.displayName })}
        >
          <Wordmark />
        </Link>
        {me.data?.isAdmin && (
          <nav aria-label={t('menu')}>
            <ul className={styles.menu}>
              {VIEWS.map((each) => (
                <li key={each}>
                  <Link
                    href={each === 'queue' ? routes.admin : to(each)}
                    aria-current={each === view && !open ? 'page' : undefined}
                    onClick={() => setDone(undefined)}
                  >
                    {t(`views.${each}`)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </header>
      <main id="content" className={styles.main} tabIndex={-1}>
        {body}
      </main>
    </div>
  );
}

'use client';

// What the links of the emails open: one's own sighting (also right after sending
// it), signing in, or the question of a family about the contact.
import type { AuthorSighting } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { exchangeLink, viewLink } from '../../api/account';
import { ApiError } from '../../api/client';
import { keepCredentials } from '../../api/credentials';
import { readStored } from '../../api/storage';
import { exchangeSightingLink, ownSighting } from '../../api/sightings';
import { ErrorState, LoadingList } from '../../ui/States';
import { forgetPending, loadPending, requestedHere } from '../account/pending';
import { SignIn } from '../account/SignIn';
import { signedIn } from '../account/useSession';
import { FinderScreen } from '../finder/FinderScreen';
import { Button } from '../../ui/Button';
import { FlowFrame } from '../shell/FlowFrame';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import { keepSession, keptSession } from '../sighting/session';
import { AskLink } from './AskLink';
import { EditSighting } from './EditSighting';
import { readFragment, releaseFragment } from './held-link';
import styles from './Manage.module.css';

type State =
  | { phase: 'opening' }
  | { phase: 'ready'; sighting: AuthorSighting; token: string }
  | { phase: 'expired' | 'none' | 'entered' | 'staleSignIn' }
  /** A sign-in link that this browser did not ask for: nothing without a tap. */
  | { phase: 'confirm'; email: string; current?: string }
  | { phase: 'failed'; error: unknown };

function signInFailed(error: unknown): State {
  const expired = error instanceof ApiError && error.code === 'LINK_EXPIRED';
  if (!expired) return { phase: 'failed', error };
  // Pressed a second time, by somebody who is already in.
  return { phase: readStored('session') ? 'entered' : 'staleSignIn' };
}

/** The account of this browser, if it has one open. */
function currentEmail(): string | undefined {
  const session = readStored('session');
  return session ? (JSON.parse(session) as { email: string }).email : undefined;
}

/**
 * Anybody can ask for a link to their own account and send it to somebody else,
 * who would then write their home and their number into it. So it signs in by
 * itself only in the browser that asked for it.
 */
async function openSignIn(token: string): Promise<State> {
  try {
    const email = await viewLink(token);
    if (requestedHere(email)) return signIn(token);
    return { phase: 'confirm', email, current: currentEmail() };
  } catch (error) {
    return signInFailed(error);
  }
}

/** A sign-in link works once, however many times the screen asks for it. */
const exchanged = new Map<string, Promise<State>>();

function signIn(token: string): Promise<State> {
  let entry = exchanged.get(token);
  if (!entry) {
    entry = exchangeLink(token).then(
      (result): State => {
        keepCredentials(result);
        signedIn(result.me);
        return { phase: 'entered' };
      },
      (error: unknown): State => {
        const failed = signInFailed(error);
        if (failed.phase === 'failed') exchanged.delete(token);
        return failed;
      },
    );
    exchanged.set(token, entry);
  }
  return entry;
}

async function open(fragment: string): Promise<State> {
  // Sign-in links use the same address; sighting links say what they are.
  if (fragment && !fragment.startsWith('s.')) return openSignIn(fragment);
  try {
    if (fragment) keepSession(await exchangeSightingLink(fragment));
    const session = keptSession();
    if (!session) return { phase: 'none' };
    const sighting = await ownSighting(session.sightingId, session.sightingToken);
    return { phase: 'ready', sighting, token: session.sightingToken };
  } catch (error) {
    const code = error instanceof ApiError ? error.code : undefined;
    if (code === 'LINK_EXPIRED' || code === 'UNAUTHORIZED') return { phase: 'expired' };
    if (code === 'NOT_FOUND') return { phase: 'none' };
    return { phase: 'failed', error };
  }
}

const TITLES = {
  expired: 'expiredTitle',
  entered: 'enteredTitle',
  staleSignIn: 'expiredTitle',
  confirm: 'enterTitle',
} as const;

export function ManageSighting() {
  const [fragment] = useState(readFragment);
  // The link of whoever saw an animal, answered without an account.
  if (fragment.startsWith('c.')) return <FinderScreen token={fragment} />;
  return <OwnLink fragment={fragment} />;
}

function OwnLink({ fragment }: { fragment: string }) {
  const t = useTranslations('manage');
  const shell = useTranslations('shell');
  const routes = useRoutes();
  const router = useRouter();
  const errorText = useErrorText();
  // Where the person was when they asked for the link.
  const [returnTo] = useState(() => loadPending()?.returnTo ?? routes.mine);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State>({ phase: 'opening' });

  useEffect(() => {
    let current = true;
    void open(fragment).then((next) => {
      if (!current) return;
      if (next.phase !== 'failed' && next.phase !== 'confirm') releaseFragment();
      setState(next);
      if (next.phase === 'entered') {
        forgetPending();
        router.replace(returnTo);
      }
    });
    return () => {
      current = false;
    };
  }, [fragment, attempt, returnTo, router]);

  const update = useCallback(
    (sighting: AuthorSighting) =>
      setState((old) => (old.phase === 'ready' ? { ...old, sighting } : old)),
    [],
  );

  const closed = state.phase === 'ready' && state.sighting.status === 'CLOSED';

  const enter = async () => {
    setState({ phase: 'opening' });
    const next = await signIn(fragment);
    if (next.phase !== 'failed') releaseFragment();
    setState(next);
    if (next.phase === 'entered') {
      forgetPending();
      router.replace(returnTo);
    }
  };

  return (
    <FlowFrame>
      <div className={styles.head} data-surface="block">
        <h1>
          {t(
            state.phase in TITLES
              ? TITLES[state.phase as keyof typeof TITLES]
              : closed
                ? 'closedTitle'
                : 'title',
          )}
        </h1>
      </div>
      {state.phase === 'opening' && <LoadingList message={t('opening')} count={1} />}
      {state.phase === 'ready' &&
        (closed ? (
          <div className={styles.body}>
            <p>{t('closedBody')}</p>
          </div>
        ) : (
          <EditSighting
            key={state.sighting.id}
            sighting={state.sighting}
            token={state.token}
            onChange={update}
            onExpired={() => setState({ phase: 'expired' })}
          />
        ))}
      {(state.phase === 'expired' || state.phase === 'none') && (
        <div className={styles.body}>
          <p>{t(state.phase === 'expired' ? 'expiredBody' : 'noneBody')}</p>
          <AskLink />
        </div>
      )}
      {state.phase === 'entered' && (
        <div className={styles.body}>
          <p role="status">{t('entered')}</p>
          <Link href={returnTo} className={styles.home}>
            {t('goOn')}
          </Link>
        </div>
      )}
      {state.phase === 'confirm' && (
        <div className={styles.body}>
          <p>{t('enterBody', { email: state.email })}</p>
          {state.current && <p>{t('enterSwitch', { email: state.current })}</p>}
          <Button onClick={() => void enter()}>{t('enter')}</Button>
          <Link href={routes.home} onClick={releaseFragment} className={styles.home}>
            {t('enterCancel')}
          </Link>
        </div>
      )}
      {state.phase === 'staleSignIn' && (
        <div className={styles.body}>
          <p>{t('staleSignIn')}</p>
          <SignIn returnTo={returnTo} onSignedIn={() => router.replace(returnTo)} />
        </div>
      )}
      {state.phase === 'failed' && (
        <ErrorState
          title={t('failed')}
          body={errorText(state.error)}
          retryLabel={t('retry')}
          onRetry={() => {
            setState({ phase: 'opening' });
            setAttempt((n) => n + 1);
          }}
        />
      )}
      {state.phase !== 'confirm' && (
        <Link href={routes.home} className={styles.home}>
          {shell('home')}
        </Link>
      )}
    </FlowFrame>
  );
}

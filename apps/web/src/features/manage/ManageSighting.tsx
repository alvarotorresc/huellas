'use client';

// What the links of the emails open: one's own sighting (also right after sending
// it), signing in, the question of a family about the contact, the reminder of a
// report and the profile of an adopted animal.
import type { AuthorSighting } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { exchangeLink, viewLink } from '../../api/account';
import { ApiError } from '../../api/client';
import { keepCredentials } from '../../api/credentials';
import { readStored } from '../../api/storage';
import { exchangeSightingLink, ownSighting } from '../../api/sightings';
import { Photo } from '../../ui/Photo';
import { ErrorState, LoadingList } from '../../ui/States';
import { forgetPending, loadPending, requestedHere } from '../account/pending';
import { SignIn } from '../account/SignIn';
import { signedIn } from '../account/useSession';
import { Waitlist } from '../account/Waitlist';
import { AdoptionLinkScreen } from '../adoption-link/AdoptionLinkScreen';
import { useWhen } from '../animal/describe';
import { photoSource } from '../animal/photo';
import { FinderScreen } from '../finder/FinderScreen';
import { ReportLinkScreen } from '../report-link/ReportLinkScreen';
import { Button, ButtonLink } from '../../ui/Button';
import { FlowFrame } from '../shell/FlowFrame';
import { LinkScreen } from '../shell/LinkScreen';
import type { CastMember } from '../shell/LinkScreen';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import { isOwnSighting, rememberOwnSighting } from '../sighting/own';
import { keepSession, keptSession } from '../sighting/session';
import type { SightingSession } from '../sighting/session';
import { AskLink } from './AskLink';
import { EditSighting } from './EditSighting';
import { hideFragment, readFragment, releaseFragment } from './held-link';
import { linkKindOf } from './link-kind';
import styles from './Manage.module.css';

type State =
  | { phase: 'opening' }
  | { phase: 'ready'; sighting: AuthorSighting; token: string }
  | { phase: 'expired' | 'none' | 'entered' | 'staleSignIn' | 'paused' }
  /** A sign-in link that this browser did not ask for: nothing without a tap. */
  | { phase: 'confirm'; email: string; current?: string }
  /** The link of a sighting that was not published from here. */
  | { phase: 'theirs'; sighting: AuthorSighting; session: SightingSession }
  | { phase: 'failed'; error: unknown };

function signInFailed(error: unknown): State {
  if (error instanceof ApiError && error.code === 'SIGNUPS_PAUSED') return { phase: 'paused' };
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

function failureOf(error: unknown): State {
  const code = error instanceof ApiError ? error.code : undefined;
  if (code === 'LINK_EXPIRED' || code === 'UNAUTHORIZED') return { phase: 'expired' };
  if (code === 'NOT_FOUND') return { phase: 'none' };
  return { phase: 'failed', error };
}

/**
 * Whoever writes into a sighting can be read by whoever holds its link, so a link
 * sent by somebody else must not pass for one's own: unless the sighting was
 * published from this device, it is shown and asked about before it opens.
 */
async function openSighting(token: string): Promise<State> {
  const session = await exchangeSightingLink(token);
  const sighting = await ownSighting(session.sightingId, session.sightingToken);
  const mine =
    keptSession()?.sightingId === session.sightingId || isOwnSighting(session.sightingId);
  if (!mine) return { phase: 'theirs', sighting, session };
  keepSession(session);
  return { phase: 'ready', sighting, token: session.sightingToken };
}

/** `asked` is the sighting a notification was about; an account reads its own. */
async function open(fragment: string, asked: string | null): Promise<State> {
  try {
    if (linkKindOf(fragment) === 'sighting' && fragment) return await openSighting(fragment);
    // Sign-in links use the same address; the others say what they are.
    if (fragment) return await openSignIn(fragment);
    const kept = keptSession();
    const session =
      asked && kept?.sightingId !== asked ? { sightingId: asked, sightingToken: '' } : kept;
    if (!session) return { phase: 'none' };
    const sighting = await ownSighting(session.sightingId, session.sightingToken);
    return { phase: 'ready', sighting, token: session.sightingToken };
  } catch (error) {
    return failureOf(error);
  }
}

const TITLES = {
  expired: 'expiredTitle',
  entered: 'enteredTitle',
  staleSignIn: 'expiredTitle',
  confirm: 'enterTitle',
  theirs: 'theirsTitle',
  paused: 'pausedTitle',
} as const;

const ASLEEP: readonly CastMember[] = [{ character: 'loafcat' }];
const GLAD: readonly CastMember[] = [{ character: 'mongrel', mood: 'happy', look: [0, 0.8] }];
const ASKING: readonly CastMember[] = [{ character: 'mongrel', mood: 'attentive', look: [0, 0.9] }];
const CURIOUS: readonly CastMember[] = [
  { character: 'dachshund', mood: 'attentive', look: [0, 0.9] },
];

export function ManageSighting() {
  const [link, setLink] = useState(() => ({ fragment: readFragment(), visit: 0 }));
  const { fragment, visit } = link;

  // Another link opened on this same page, as a tapped notification does, only
  // changes what follows the `#`: nothing loads again. It may even be the same
  // one, since the link of a report never changes.
  useEffect(() => {
    const again = () => {
      if (!window.location.hash) return;
      const next = readFragment();
      hideFragment();
      setLink((before) => ({ fragment: next, visit: before.visit + 1 }));
    };
    window.addEventListener('hashchange', again);
    return () => window.removeEventListener('hashchange', again);
  }, []);

  useEffect(hideFragment, []);

  switch (fragment ? linkKindOf(fragment) : null) {
    case 'contact':
      return <FinderScreen key={visit} token={fragment} />;
    case 'report':
      return <ReportLinkScreen key={visit} token={fragment} />;
    case 'adoption':
      return <AdoptionLinkScreen key={visit} token={fragment} />;
    default:
      return <OwnLink key={visit} fragment={fragment} />;
  }
}

function OwnLink({ fragment }: { fragment: string }) {
  const t = useTranslations('manage');
  const view = useTranslations('sightingView');
  const form = useTranslations('sighting');
  const routes = useRoutes();
  const router = useRouter();
  const errorText = useErrorText();
  // Where the person was when they asked for the link.
  const [returnTo] = useState(() => loadPending()?.returnTo ?? routes.mine);
  const [asked] = useState(() => new URLSearchParams(window.location.search).get('sighting'));
  const when = useWhen();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State>({ phase: 'opening' });

  useEffect(() => {
    let current = true;
    void open(fragment, asked).then((next) => {
      if (!current) return;
      if (!['failed', 'confirm', 'theirs'].includes(next.phase)) releaseFragment();
      setState(next);
      if (next.phase === 'entered') {
        forgetPending();
        router.replace(returnTo);
      }
    });
    return () => {
      current = false;
    };
  }, [fragment, asked, attempt, returnTo, router]);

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

  const home = (label: string) => (
    <Link href={routes.home} onClick={releaseFragment} className={styles.link}>
      {label}
    </Link>
  );

  if (state.phase === 'ready') {
    return (
      <FlowFrame wide tabs>
        <div className={styles.head} data-grave={closed || undefined}>
          <h1>{t(closed ? 'closedTitle' : 'title')}</h1>
          <p>{t(closed ? 'closedBody' : 'lead')}</p>
        </div>
        {closed ? (
          <div className={styles.over}>
            <ButtonLink inline href={routes.explore}>
              {form('seeMap')}
            </ButtonLink>
          </div>
        ) : (
          <EditSighting
            key={state.sighting.id}
            sighting={state.sighting}
            token={state.token}
            onChange={update}
            onExpired={() => setState({ phase: 'expired' })}
          />
        )}
      </FlowFrame>
    );
  }

  const title = t(state.phase in TITLES ? TITLES[state.phase as keyof typeof TITLES] : 'title');
  let lead: ReactNode;
  let actions: ReactNode;
  let cast: readonly CastMember[] | undefined = ASLEEP;
  let photo: ReactNode;

  switch (state.phase) {
    case 'opening':
      cast = undefined;
      actions = <LoadingList message={t('opening')} count={1} />;
      break;
    case 'expired':
    case 'none':
      lead = <p>{t(state.phase === 'expired' ? 'expiredBody' : 'noneBody')}</p>;
      actions = <AskLink />;
      break;
    case 'entered':
      cast = GLAD;
      lead = <p role="status">{t('entered')}</p>;
      actions = <ButtonLink href={returnTo}>{t('goOn')}</ButtonLink>;
      break;
    case 'confirm':
      cast = ASKING;
      lead = (
        <>
          <p>{t('enterBody', { email: state.email })}</p>
          {state.current && <p>{t('enterSwitch', { email: state.current })}</p>}
        </>
      );
      actions = (
        <>
          <Button onClick={() => void enter()}>{t('enter')}</Button>
          {home(t('enterCancel'))}
        </>
      );
      break;
    case 'theirs': {
      const { session, sighting } = state;
      cast = CURIOUS;
      photo = sighting.photo && !sighting.photo.sensitive && (
        <Photo {...photoSource(sighting.photo)} alt={view('photo')} priority />
      );
      lead = (
        <>
          <p>
            {t(sighting.inCustody ? 'theirsHeld' : 'theirsSeen', {
              species: sighting.species,
              ...when.full(sighting.occurredAt, sighting.location),
            })}
          </p>
          <p>{t('theirsWarning')}</p>
        </>
      );
      actions = (
        <>
          <Button
            onClick={() => {
              keepSession(session);
              rememberOwnSighting(session.sightingId);
              releaseFragment();
              setState({ phase: 'ready', sighting, token: session.sightingToken });
            }}
          >
            {t('theirsOpen')}
          </Button>
          {home(t('theirsCancel'))}
        </>
      );
      break;
    }
    case 'paused':
      actions = <Waitlist />;
      break;
    case 'staleSignIn':
      lead = <p>{t('staleSignIn')}</p>;
      actions = <SignIn returnTo={returnTo} onSignedIn={() => router.replace(returnTo)} />;
      break;
    case 'failed':
      // Nobody is drawn next to a failure.
      cast = undefined;
      actions = (
        <ErrorState
          title={t('failed')}
          body={errorText(state.error)}
          retryLabel={t('retry')}
          onRetry={() => {
            setState({ phase: 'opening' });
            setAttempt((n) => n + 1);
          }}
        />
      );
      break;
  }

  return (
    <FlowFrame wide={Boolean(photo)}>
      <LinkScreen title={title} photo={photo} cast={cast} actions={actions}>
        {lead}
      </LinkScreen>
    </FlowFrame>
  );
}

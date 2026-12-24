'use client';

// Where the link of an email leads. The API says what it was about as things stand
// now, and the screen of that opens.
import { notificationDestinationSchema } from '@huellas/shared';
import type { NotificationDestination, NotificationRule } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect } from 'react';
import { z } from 'zod';
import { ApiError, request } from '../../api/client';
import { ErrorState, LoadingList } from '../../ui/States';
import { SignIn } from '../account/SignIn';
import { useSession } from '../account/useSession';
import { holdFragment, releaseFragment } from '../manage/held-link';
import { FlowFrame } from '../shell/FlowFrame';
import { LinkScreen } from '../shell/LinkScreen';
import type { CastMember } from '../shell/LinkScreen';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';
import styles from './Landing.module.css';

const path = (id: string) => `/api/v1/notifications/${encodeURIComponent(id)}`;

type Found = NotificationDestination;
type Routes = ReturnType<typeof useRoutes>;
type Screen = (found: Found, routes: Routes) => string | null;

const panel =
  (tab: string): Screen =>
  (_, routes) =>
    `${routes.panel}?tab=${tab}`;

/**
 * The screen of each destination a notification can have. Every one of them is
 * listed, so that a new one does not compile until it has a screen. `null` is
 * said on this page instead: the thing is gone or there is nothing to open.
 */
export const SCREENS: Record<NotificationRule['destination'], Screen> = {
  NONE: () => null,
  SESSION: (_, routes) => routes.account,
  OWN_REPORT: ({ reportId }, routes) => (reportId ? `${routes.mine}?report=${reportId}` : null),
  OWN_SIGHTING: ({ sightingId }, routes) =>
    sightingId ? `${routes.manage}?sighting=${sightingId}` : null,
  MATCHED_SIGHTING: ({ reportId, matchId }, routes) =>
    reportId ? `${routes.mine}?report=${reportId}${matchId ? `&match=${matchId}` : ''}` : null,
  PUBLIC_REPORT: ({ reportCode }, routes) => (reportCode ? routes.report(reportCode) : null),
  PUBLIC_SIGHTING: ({ sightingId }, routes) =>
    sightingId ? routes.exploreSighting(sightingId) : null,
  ZONE_DIGEST: ({ since }, routes) =>
    since ? `${routes.zones}?since=${encodeURIComponent(since)}` : routes.zones,
  SHELTER_PANEL: panel('intakes'),
  // Somebody says an animal is theirs: straight to that one.
  SHELTER_SIGHTING: ({ entity }, routes) =>
    `${routes.panel}?tab=intakes${entity?.type === 'SIGHTING' ? `&intake=${entity.id}` : ''}`,
  SHELTER_TRANSFER: panel('transfers'),
  SHELTER_MATCHES: panel('owners'),
  SHELTER_ANIMAL: panel('adoptions'),
  ADOPTION_ANIMAL: panel('adoptions'),
  VERIFICATION: panel('intakes'),
  ADMIN_SHELTER: (_, routes) => routes.admin,
  ADMIN_COMPLAINT: (_, routes) => routes.admin,
  ANIMAL_TRANSFER: (_, routes) => routes.animals,
  // What was taken down has no page any more: a listing is still in the panel,
  // and the rest is explained right here.
  REMOVED_CONTENT: ({ entity }, routes) =>
    entity?.type === 'ANIMAL' ? `${routes.panel}?tab=adoptions` : null,
};

export function screenOf(found: Found, routes: Routes): string | null {
  // The question about a contact is answered on the screen of the email links.
  if (found.contactToken) return `${routes.manage}#${found.contactToken}`;
  // A match says which report and sighting, whatever it was announced as.
  if (found.reportId && found.matchId) return SCREENS.MATCHED_SIGHTING(found, routes);
  const screen = SCREENS[found.destination as NotificationRule['destination']];
  return screen?.(found, routes) ?? null;
}

const ASLEEP: readonly CastMember[] = [{ character: 'loafcat' }];

/** `given` is the id where the address cannot carry it as a path: in the packaged app. */
export function NotificationLanding({ id: given }: { id?: string }) {
  const t = useTranslations('landing');
  const routes = useRoutes();
  const router = useRouter();
  const session = useSession();
  const errorText = useErrorText();
  const params = useParams<{ id: string }>();
  const id = given ?? params.id;
  // Signing in reads it again.
  const signedIn = Boolean(session);
  const load = useCallback(
    async (signal: AbortSignal) => {
      const { data } = await request(path(id), {
        schema: notificationDestinationSchema,
        signal,
        cache: 'no-store',
      });
      return { data, signedIn };
    },
    [id, signedIn],
  );
  const { data: found, error, reload } = useLoad(load);
  const screen = found && screenOf(found.data, routes);

  useEffect(() => {
    if (!screen) return;
    // It only counts the tap: nobody waits for it.
    void request(`${path(id)}/opened`, { method: 'POST', schema: z.unknown() }).catch(
      () => undefined,
    );
    // The router changes the address after the screen is drawn: the token goes by
    // the place where the screen of the links keeps it.
    const [address, token] = screen.split('#');
    // One held from an earlier link would take the place of this screen.
    releaseFragment();
    router.replace(token && holdFragment(token) ? address! : screen);
  }, [screen, id, router]);

  const code = error instanceof ApiError ? error.code : undefined;
  const removed = found?.data.destination === 'REMOVED_CONTENT' && !screen;
  const missing = !found && code === 'NOT_FOUND';
  const nothing = missing || removed || Boolean(found && !screen);
  // Said as such: waiting is not what is asked of whoever has to sign in.
  const locked = !found && code === 'UNAUTHORIZED';

  let lead;
  let actions;
  if (locked) {
    lead = <p>{t('signInLead')}</p>;
    actions = <SignIn returnTo={`/n/${id}`} />;
  } else if (missing) {
    // An invitation to a shelter may be opened with another account than the invited one.
    lead = <p>{t('invited')}</p>;
    actions = (
      <Link href={routes.panel} className={styles.main}>
        {t('toPanel')}
      </Link>
    );
  } else if (!found && error !== undefined) {
    actions = (
      <ErrorState
        title={t('failed')}
        body={errorText(error)}
        retryLabel={t('retry')}
        onRetry={reload}
      />
    );
  } else if (removed) {
    lead = <p>{t('removed')}</p>;
  } else if (!nothing) {
    actions = <LoadingList message={t('opening')} count={1} />;
  }

  return (
    <FlowFrame>
      <LinkScreen
        title={t(locked ? 'signInTitle' : nothing ? 'goneTitle' : 'title')}
        // Something taken down after a complaint is no moment for a drawing.
        cast={nothing && !removed ? ASLEEP : undefined}
        actions={actions}
      >
        {lead}
      </LinkScreen>
    </FlowFrame>
  );
}

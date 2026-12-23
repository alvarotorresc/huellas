'use client';

// Where the link of an email leads. The API says what it was about as things stand
// now, and the screen of that opens.
import { notificationDestinationSchema } from '@huellas/shared';
import type { NotificationDestination } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect } from 'react';
import { z } from 'zod';
import { ApiError, request } from '../../api/client';
import { Block, Question } from '../../ui/Block';
import { ErrorState, LoadingList } from '../../ui/States';
import { SignIn } from '../account/SignIn';
import { useSession } from '../account/useSession';
import { FlowFrame } from '../shell/FlowFrame';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';
import styles from './Landing.module.css';

const path = (id: string) => `/api/v1/notifications/${encodeURIComponent(id)}`;

/** The part of the panel of a shelter each of its notices is about. */
const PANEL_TABS: Partial<Record<string, string>> = {
  SHELTER_PANEL: 'intakes',
  SHELTER_SIGHTING: 'intakes',
  SHELTER_TRANSFER: 'transfers',
  SHELTER_MATCHES: 'owners',
  SHELTER_ANIMAL: 'adoptions',
  ADOPTION_ANIMAL: 'adoptions',
  ADMIN_SHELTER: 'intakes',
  VERIFICATION: 'intakes',
};

export function screenOf(
  {
    destination,
    reportId,
    reportCode,
    sightingId,
    matchId,
    since,
    entity,
  }: NotificationDestination,
  routes: ReturnType<typeof useRoutes>,
): string | null {
  if (reportId && matchId) return `${routes.mine}?report=${reportId}&match=${matchId}`;
  if (destination === 'OWN_REPORT' && reportId) return `${routes.mine}?report=${reportId}`;
  if (destination === 'PUBLIC_REPORT' && reportCode) return routes.report(reportCode);
  if (destination === 'PUBLIC_SIGHTING' && sightingId) return routes.exploreSighting(sightingId);
  if (destination === 'OWN_SIGHTING' && sightingId) return routes.manage;
  if (destination === 'SESSION') return routes.account;
  if (destination === 'ZONE_DIGEST') {
    return since ? `${routes.zones}?since=${encodeURIComponent(since)}` : routes.zones;
  }
  const tab = PANEL_TABS[destination];
  if (tab) return `${routes.panel}?tab=${tab}`;
  if (destination === 'ANIMAL_TRANSFER') return routes.animals;
  if (destination === 'REMOVED_CONTENT' && entity?.type === 'LOST_REPORT') {
    return `${routes.mine}?report=${entity.id}`;
  }
  return null;
}

export function NotificationLanding() {
  const t = useTranslations('landing');
  const routes = useRoutes();
  const router = useRouter();
  const session = useSession();
  const errorText = useErrorText();
  const { id } = useParams<{ id: string }>();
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
    router.replace(screen);
  }, [screen, id, router]);

  const code = error instanceof ApiError ? error.code : undefined;
  let body;
  if (!found && code === 'UNAUTHORIZED') {
    body = <SignIn returnTo={`/n/${id}`} />;
  } else if (!found && code === 'NOT_FOUND') {
    body = <p>{t('gone')}</p>;
  } else if (!found && error !== undefined) {
    body = (
      <ErrorState
        title={t('failed')}
        body={errorText(error)}
        retryLabel={t('retry')}
        onRetry={reload}
      />
    );
  } else if (found && !screen) {
    body = <p>{t('gone')}</p>;
  } else {
    body = <LoadingList message={t('opening')} count={1} />;
  }

  return (
    <FlowFrame>
      <Block>
        <Question title={t('title')} />
      </Block>
      <div className={styles.body}>
        {body}
        <Link href={routes.home} className={styles.home}>
          {t('home')}
        </Link>
      </div>
    </FlowFrame>
  );
}

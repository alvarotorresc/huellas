'use client';

// "My zones": up to three places somebody wants to hear about, the hours of
// silence and what has come in. Each screen is told apart by the address, so the
// back button works and the packaged app needs no more pages.
import { limits } from '@huellas/shared';
import type { AlertZone } from '@huellas/shared';
import {
  Bell,
  BellSlash,
  CaretRight,
  LockSimple,
  MapPin,
  Moon,
  Plus,
} from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { alertZones } from '../../api/zones';
import { ButtonLink } from '../../ui/Button';
import { PageHead } from '../../ui/PageHead';
import { ErrorState, LoadingList } from '../../ui/States';
import { SignedOut } from '../account/SignedOut';
import { SignIn } from '../account/SignIn';
import { PushPrompt } from '../notifications/PushPrompt';
import { useSession } from '../account/useSession';
import { WholeFrame } from '../shell/WholeFrame';
import { useRoutes } from '../shell/routes';
import { Shell } from '../shell/Shell';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';
import { LatestAlerts } from './LatestAlerts';
import { QuietHoursBlock } from './QuietHoursBlock';
import { useRadiusText } from './radius';
import { ZonesExample } from './ZonesExample';
import { ZoneEditor } from './ZoneEditor';
import styles from './Zones.module.css';

type Done = 'saved' | 'deleted';

export function ZonesScreen() {
  const t = useTranslations('zones');
  const routes = useRoutes();
  const router = useRouter();
  const params = useSearchParams();
  const session = useSession();
  const errorText = useErrorText();
  const list = useLoad(session ? alertZones : null);
  const [done, setDone] = useState<Done>();

  const editingId = params.get('zone');
  const editing = list.data?.find((zone) => zone.id === editingId);
  const since = params.get('since') ?? undefined;
  // With none yet, the way to the first one is the screen itself.
  const adding =
    params.has('new') || (list.data?.length === 0 && since === undefined && done === undefined);

  const leave = (zones: AlertZone[], outcome?: Done) => {
    list.set(zones);
    setDone(outcome);
    router.replace(routes.zones);
  };

  if (
    session &&
    list.data &&
    (editing || (adding && list.data.length < limits.alertZonesPerUser))
  ) {
    const zones = list.data;
    return (
      <WholeFrame>
        <ZoneEditor
          key={editing?.id ?? 'new'}
          zone={editing}
          others={zones.filter((zone) => zone.id !== editing?.id)}
          onBack={() => router.push(zones.length > 0 ? routes.zones : routes.home)}
          onSaved={(zone) =>
            leave(
              editing ? zones.map((each) => (each.id === zone.id ? zone : each)) : [...zones, zone],
              'saved',
            )
          }
          onDeleted={() => {
            leave(
              zones.filter((zone) => zone.id !== editing?.id),
              'deleted',
            );
          }}
        />
      </WholeFrame>
    );
  }

  if (session === null) {
    return (
      <Shell current="zones">
        <SignedOut
          title={t('title')}
          lead={t('why')}
          example={<ZonesExample />}
          lively
          gains={{
            title: t('gainsTitle'),
            items: [
              { icon: MapPin, text: t('gains.places', { max: limits.alertZonesPerUser }) },
              { icon: Bell, tone: 'amber', text: t('gains.choose') },
              { icon: Moon, tone: 'amber', text: t('gains.night') },
              { icon: LockSimple, tone: 'blue', text: t('gains.private') },
            ],
          }}
          steps={[t('steps.enter'), t('steps.place'), t('steps.hear')]}
        >
          <SignIn returnTo={routes.zones} note={t('emailNote')} />
        </SignedOut>
      </Shell>
    );
  }

  let body;
  if (list.error && !list.data) {
    body = (
      <ErrorState
        title={t('failed')}
        body={errorText(list.error)}
        retryLabel={t('retry')}
        onRetry={list.reload}
      />
    );
  } else if (!list.data) {
    body = <LoadingList message={t('loading')} count={2} />;
  } else {
    body = (
      <div className={styles.columns}>
        <div className={styles.body}>
          <p role="status" className={styles.done}>
            {done && t(done)}
          </p>
          <ZoneList zones={list.data} />
          {list.data.length > 0 && <PushPrompt reason="zones" />}
          <p className={styles.private}>
            <LockSimple weight="bold" aria-hidden="true" />
            {t('private')}
          </p>
        </div>
        <QuietHoursBlock />
        <LatestAlerts since={since} />
      </div>
    );
  }

  return (
    <Shell current="zones">
      <PageHead title={t('title')}>{t('why')}</PageHead>
      {body}
    </Shell>
  );
}

function ZoneList({ zones }: { zones: AlertZone[] }) {
  const t = useTranslations('zones');
  const routes = useRoutes();
  const radius = useRadiusText();

  return (
    <>
      <ul className={styles.zones}>
        {zones.map((zone) => {
          const muted = zone.status === 'MUTED';
          const Icon = muted ? BellSlash : Bell;
          const what =
            zone.notifyReports && zone.notifySightings
              ? 'both'
              : zone.notifyReports
                ? 'lost'
                : 'seen';
          return (
            <li key={zone.id}>
              <Link href={`${routes.zones}?zone=${zone.id}`} className={styles.zone}>
                <Icon weight={muted ? 'bold' : 'fill'} aria-hidden="true" />
                <span>
                  <span className={styles.name}>{zone.name}</span>
                  <span className={styles.hint}>
                    {t('summary', { radius: radius(zone.radiusMeters), what })}
                  </span>
                  {muted && <span className={styles.muted}>{t('muted')}</span>}
                </span>
                <CaretRight weight="bold" aria-hidden="true" />
              </Link>
            </li>
          );
        })}
      </ul>
      {zones.length < limits.alertZonesPerUser ? (
        <ButtonLink
          variant="secondary"
          icon={<Plus weight="bold" aria-hidden="true" />}
          href={`${routes.zones}?new=1`}
        >
          {t('add')}
        </ButtonLink>
      ) : (
        <p className={styles.hint}>{t('full', { max: limits.alertZonesPerUser })}</p>
      )}
    </>
  );
}

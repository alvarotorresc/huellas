'use client';

// What has come into the zones, as it stands now. A grouped notification opens
// this list, from the moment it spoke of.
import type { ZoneAlert } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useCallback } from 'react';
import { zoneAlerts } from '../../api/zones';
import { Button } from '../../ui/Button';
import { StatusTag } from '../../ui/StatusTag';
import { useWhen } from '../animal/describe';
import { useRoutes } from '../shell/routes';
import { useLoad } from '../shell/useLoad';
import styles from './Zones.module.css';

export function LatestAlerts({ since }: { since?: string }) {
  const t = useTranslations('zones');
  const load = useCallback((signal: AbortSignal) => zoneAlerts(since, signal), [since]);
  const { data, error, reload } = useLoad(load);

  return (
    <section className={styles.latest} aria-labelledby="latest-title">
      <h2 id="latest-title">{t(since ? 'since' : 'latest')}</h2>
      {!data && error !== undefined && (
        <>
          <p role="alert">{t('latestFailed')}</p>
          <Button variant="secondary" onClick={reload}>
            {t('retry')}
          </Button>
        </>
      )}
      {!data && error === undefined && <p role="status">{t('loading')}</p>}
      {data?.length === 0 && <p className={styles.hint}>{t('latestEmpty')}</p>}
      {data && data.length > 0 && (
        <ul>
          {data.map((alert) => (
            <li key={alert.type === 'REPORT' ? alert.code : alert.sightingId}>
              <Alert alert={alert} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Alert({ alert }: { alert: ZoneAlert }) {
  const t = useTranslations('zones');
  const routes = useRoutes();
  const when = useWhen();
  const over = alert.state === 'FOUND' ? 'ended' : alert.state !== 'CURRENT' ? 'closed' : null;
  const href =
    alert.type === 'REPORT' ? routes.report(alert.code) : routes.exploreSighting(alert.sightingId);
  const title =
    alert.type === 'REPORT'
      ? t('lostAlert', { name: alert.name ?? 'none' })
      : t('seenAlert', { species: alert.species, custody: alert.inCustody ? 'yes' : 'no' });
  const time = when.inline(alert.at);

  return (
    <Link href={href} className={styles.alert}>
      <StatusTag
        status={alert.type === 'REPORT' ? 'lost' : alert.inCustody ? 'inCustody' : 'seen'}
      />
      <span className={styles.name}>{title}</span>
      <span className={styles.hint}>
        {[alert.areaLabel, t('inZone', { zone: alert.zoneName ?? 'none', when: time })]
          .filter(Boolean)
          .join('. ')}
      </span>
      {over && <span className={styles.muted}>{t(over)}</span>}
    </Link>
  );
}

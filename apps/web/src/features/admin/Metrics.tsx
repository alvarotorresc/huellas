'use client';

// How the service is doing, in ten figures that name nobody.
import type { Metrics as Figures } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';
import { metrics } from '../../api/admin';
import { LoadingList } from '../../ui/States';
import { Segmented } from '../../ui/Segmented';
import { useLoad } from '../shell/useLoad';
import styles from './Admin.module.css';
import { Failure } from './Failure';

const PERIODS = ['month', 'quarter', 'all'] as const;
type Period = (typeof PERIODS)[number];

function since(period: Period): string | undefined {
  if (period === 'month') return undefined;
  if (period === 'all') return '2000-01-01T00:00:00.000Z';
  return new Date(Date.now() - 90 * 86_400_000).toISOString();
}

const number = (value: number) => value.toLocaleString('es-ES', { maximumFractionDigits: 1 });
const percent = (ratio: number) => `${Math.round(ratio * 100)} %`;

export function Metrics() {
  const t = useTranslations('admin');
  const [period, setPeriod] = useState<Period>('month');
  const load = useCallback((signal: AbortSignal) => metrics(since(period), signal), [period]);
  const { data, error, reload } = useLoad(load);

  return (
    <>
      <h1>{t('metrics.title')}</h1>
      <Segmented
        label={t('metrics.period')}
        value={period}
        onChange={setPeriod}
        options={PERIODS.map((value) => ({ value, label: t(`metrics.periods.${value}`) }))}
      />
      {error !== undefined && !data ? (
        <Failure error={error} onRetry={reload} />
      ) : !data ? (
        <LoadingList message={t('loading')} />
      ) : (
        <Values figures={data} />
      )}
    </>
  );
}

function Values({ figures }: { figures: Figures }) {
  const t = useTranslations('admin');
  const share = ({ count, total, ratio }: Figures['signups']) =>
    ratio === null
      ? { value: t('metrics.noData') }
      : { value: percent(ratio), detail: t('metrics.of', { count, total }) };
  const { hoursToFirstNotice: notice, criticalNotifications: critical, shelters } = figures;

  const rows: { key: keyof Figures; value: string; detail?: string }[] = [
    { key: 'reunions', value: number(figures.reunions) },
    { key: 'matchPrecision', ...share(figures.matchPrecision) },
    notice.median === null
      ? { key: 'hoursToFirstNotice', value: t('metrics.noData') }
      : {
          key: 'hoursToFirstNotice',
          value: t('metrics.hours', { hours: number(notice.median) }),
          detail: t('metrics.reports', { count: notice.reports }),
        },
    {
      key: 'criticalNotifications',
      value: number(critical.sent),
      detail: t('metrics.delivery', {
        delivered: critical.delivered,
        opened: critical.opened,
      }),
    },
    { key: 'anonymousSightings', value: number(figures.anonymousSightings) },
    { key: 'signups', ...share(figures.signups) },
    {
      key: 'shelters',
      value: number(shelters.verified),
      detail: t('metrics.active', { count: shelters.active }),
    },
    { key: 'adoptions', value: number(figures.adoptions) },
    {
      key: 'answeredSightings',
      ...share(figures.answeredSightings),
    },
    { key: 'outcomeNotified', ...share(figures.outcomeNotified) },
  ];

  return (
    <dl className={styles.metrics}>
      {rows.map(({ key, value, detail }) => (
        <div key={key}>
          <dt>{t(`metrics.names.${key as 'reunions'}`)}</dt>
          <dd>
            <strong>{value}</strong>
            {detail && <span>{detail}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

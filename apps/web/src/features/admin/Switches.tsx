'use client';

// What can be switched off while the moderation catches up or the disk fills:
// new accounts, and reporting without one, in an area or everywhere.
import type { Suspension, Switches as SwitchState } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';
import {
  liftSuspension,
  setSignups,
  startSuspension,
  suspensions,
  switches,
} from '../../api/admin';
import { Button } from '../../ui/Button';
import { ChipGroup } from '../../ui/ChipGroup';
import { LoadingList } from '../../ui/States';
import { PlaceSearch } from '../places/PlaceSearch';
import { useRadiusText } from '../zones/radius';
import { useLoad } from '../shell/useLoad';
import styles from './Admin.module.css';
import { Confirm } from './Confirm';
import { Failure } from './Failure';
import { dateTime } from './when';

export function Switches() {
  const t = useTranslations('admin');
  const load = useCallback(async (signal: AbortSignal) => {
    const [state, list] = await Promise.all([switches(signal), suspensions(signal)]);
    return { state, list };
  }, []);
  const { data, error, reload } = useLoad(load);
  const [done, setDone] = useState<string>();

  const changed = (message: string) => {
    setDone(message);
    reload();
  };

  return (
    <>
      <h1>{t('switches.title')}</h1>
      <p role="status" className={styles.done}>
        {done}
      </p>
      {error !== undefined && !data ? (
        <Failure error={error} onRetry={reload} />
      ) : !data ? (
        <LoadingList message={t('loading')} count={2} />
      ) : (
        <>
          <Signups state={data.state} onChanged={changed} />
          <Anonymous list={data.list} onChanged={changed} />
          <section className={styles.block} aria-labelledby="switch-room">
            <h2 id="switch-room">{t('switches.room')}</h2>
            <Gauge label={t('switches.mail')} gauge={data.state.mail} unit="mail" />
            <Gauge label={t('switches.disk')} gauge={data.state.disk} unit="disk" />
          </section>
        </>
      )}
    </>
  );
}

function Gauge({
  label,
  gauge,
  unit,
}: {
  label: string;
  gauge: SwitchState['mail'];
  unit: 'mail' | 'disk';
}) {
  const t = useTranslations('admin');
  const amount = (value: number) =>
    unit === 'mail'
      ? String(value)
      : `${(value / 1e9).toLocaleString('es-ES', { maximumFractionDigits: 1 })} GB`;

  return (
    <div className={styles.gauge}>
      <span>
        {label}: {t('switches.used', { used: amount(gauge.used), of: amount(gauge.capacity) })} (
        {gauge.percent}
        {'\u00a0'}%)
      </span>
      <meter min={0} max={100} high={80} optimum={0} value={gauge.percent} aria-label={label} />
    </div>
  );
}

function Signups({ state, onChanged }: { state: SwitchState; onChanged: (done: string) => void }) {
  const t = useTranslations('admin');
  const [asking, setAsking] = useState(false);
  const { paused, pausedBy } = state.signups;

  return (
    <section className={styles.block} aria-labelledby="switch-signups">
      <h2 id="switch-signups">{t('switches.signups')}</h2>
      <p className={styles.state}>
        {t(
          paused
            ? pausedBy === 'SPEND'
              ? 'switches.pausedDisk'
              : 'switches.paused'
            : 'switches.open',
        )}
      </p>
      {state.waiting > 0 && <p>{t('switches.waiting', { count: state.waiting })}</p>}
      {asking ? (
        <Confirm
          title={t(paused ? 'switches.resumeTitle' : 'switches.pauseTitle')}
          effects={t(paused ? 'switches.resumeEffects' : 'switches.pauseEffects', {
            count: state.waiting,
          })}
          confirmLabel={t(paused ? 'switches.resumeConfirm' : 'switches.pauseConfirm')}
          onConfirm={async () => {
            await setSignups(!paused);
            setAsking(false);
            onChanged(t(paused ? 'switches.resumed' : 'switches.stopped'));
          }}
          onCancel={() => setAsking(false)}
        />
      ) : (
        <Button variant="secondary" onClick={() => setAsking(true)}>
          {t(paused ? 'switches.resume' : 'switches.pause')}
        </Button>
      )}
    </section>
  );
}

const RADII = ['1000', '5000', '20000', '50000'] as const;
const LENGTHS = ['open', 'day', 'week'] as const;
const HOURS = { open: null, day: 24, week: 24 * 7 } as const;

function useZoneText() {
  const t = useTranslations('admin');
  const radius = useRadiusText();
  return ({ scope, areaLabel, radiusMeters }: Partial<Suspension>) =>
    scope === 'GLOBAL'
      ? t('switches.everywhere')
      : t('switches.around', {
          radius: radius(radiusMeters!),
          place: areaLabel ?? t('switches.unnamed'),
        });
}

function Anonymous({ list, onChanged }: { list: Suspension[]; onChanged: (done: string) => void }) {
  const t = useTranslations('admin');
  const zone = useZoneText();
  const [lifting, setLifting] = useState<string>();
  const [adding, setAdding] = useState(false);
  const active = list.filter((each) => each.status === 'ACTIVE');
  const past = list.filter((each) => each.status !== 'ACTIVE');

  return (
    <section className={styles.block} aria-labelledby="switch-anonymous">
      <h2 id="switch-anonymous">{t('switches.anonymous')}</h2>
      <p>{t(active.length === 0 ? 'switches.anonymousOpen' : 'switches.anonymousStopped')}</p>
      {active.length > 0 && (
        <ul className={styles.list}>
          {active.map((each) => (
            <li key={each.id}>
              <strong>{zone(each)}</strong>
              <span>{each.reason}</span>
              <span className={styles.muted}>
                {[
                  t('switches.from', { date: dateTime(each.startsAt) }),
                  each.endsAt
                    ? t('switches.until', { date: dateTime(each.endsAt) })
                    : t('switches.untilLifted'),
                ].join('. ')}
              </span>
              {lifting === each.id ? (
                <Confirm
                  title={t('switches.liftTitle')}
                  effects={t('switches.liftEffects', { zone: zone(each) })}
                  confirmLabel={t('switches.liftConfirm')}
                  onConfirm={async () => {
                    await liftSuspension(each.id);
                    setLifting(undefined);
                    onChanged(t('switches.lifted'));
                  }}
                  onCancel={() => setLifting(undefined)}
                />
              ) : (
                <Button variant="secondary" onClick={() => setLifting(each.id)}>
                  {t('switches.lift')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <Suspend
          onDone={() => {
            setAdding(false);
            onChanged(t('switches.suspended'));
          }}
          onCancel={() => setAdding(false)}
        />
      ) : (
        <Button variant="secondary" onClick={() => setAdding(true)}>
          {t('switches.suspend')}
        </Button>
      )}
      {past.length > 0 && (
        <details className={styles.history}>
          <summary>{t('switches.past', { count: past.length })}</summary>
          <ul className={styles.list}>
            {past.map((each) => (
              <li key={each.id}>
                <strong>{zone(each)}</strong>
                <span>{each.reason}</span>
                <span className={styles.muted}>
                  {t('switches.between', {
                    from: dateTime(each.startsAt),
                    to: dateTime(each.liftedAt ?? each.endsAt ?? each.startsAt),
                  })}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function Suspend({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const t = useTranslations('admin');
  const radius = useRadiusText();
  const zone = useZoneText();
  const [scope, setScope] = useState<'GLOBAL' | 'AREA'>();
  const [place, setPlace] = useState<{ lat: number; lng: number; areaLabel: string }>();
  const [meters, setMeters] = useState<(typeof RADII)[number]>('5000');
  const [length, setLength] = useState<(typeof LENGTHS)[number]>('day');

  const ready = scope === 'GLOBAL' || (scope === 'AREA' && place);
  const chosen: Partial<Suspension> = {
    scope,
    areaLabel: place?.areaLabel,
    radiusMeters: Number(meters),
  };

  return (
    <div className={styles.form}>
      <ChipGroup
        label={t('switches.where')}
        showLabel
        value={scope}
        onChange={setScope}
        options={[
          { value: 'AREA', label: t('switches.inArea') },
          { value: 'GLOBAL', label: t('switches.everywhere') },
        ]}
      />
      {scope === 'AREA' && (
        <>
          <PlaceSearch
            onPick={({ lat, lng, areaLabel, label }) =>
              setPlace({ lat, lng, areaLabel: (areaLabel ?? label).slice(0, 80) })
            }
          />
          <p role="status">{place && t('switches.chosen', { place: place.areaLabel })}</p>
          <ChipGroup
            label={t('switches.radius')}
            showLabel
            value={meters}
            onChange={setMeters}
            options={RADII.map((value) => ({ value, label: radius(Number(value)) }))}
          />
        </>
      )}
      <ChipGroup
        label={t('switches.length')}
        showLabel
        value={length}
        onChange={setLength}
        options={LENGTHS.map((value) => ({ value, label: t(`switches.lengths.${value}`) }))}
      />
      {ready ? (
        <Confirm
          title={t('switches.suspendTitle')}
          effects={t('switches.suspendEffects', {
            zone: zone(chosen),
            length: t(`switches.lengths.${length}`),
          })}
          note={{ label: t('switches.why'), hint: t('switches.whyHint') }}
          confirmLabel={t('switches.suspendConfirm')}
          onConfirm={async (reason) => {
            const hours = HOURS[length];
            await startSuspension({
              scope,
              reason,
              ...(scope === 'AREA' && {
                location: { lat: place!.lat, lng: place!.lng },
                radiusMeters: Number(meters),
                areaLabel: place!.areaLabel,
              }),
              ...(hours && { endsAt: new Date(Date.now() + hours * 3_600_000).toISOString() }),
            });
            onDone();
          }}
          onCancel={onCancel}
        />
      ) : (
        <Button variant="text" onClick={onCancel}>
          {t('cancel')}
        </Button>
      )}
    </div>
  );
}

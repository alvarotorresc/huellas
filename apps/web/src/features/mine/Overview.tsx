'use client';

import { CheckCircle, Clock, PencilSimple, Printer } from '@phosphor-icons/react/dist/ssr';
import type { OwnerLostReport, OwnerMatch } from '@huellas/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button, ButtonLink } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { MapView } from '../../ui/map/MapView';
import type { MapItem } from '../../ui/map/MapView';
import { Photo } from '../../ui/Photo';
import { Segmented } from '../../ui/Segmented';
import { SightingCard } from '../../ui/SightingCard';
import { ErrorState, LoadingList } from '../../ui/States';
import { StatusTag } from '../../ui/StatusTag';
import { useWhen } from '../animal/describe';
import { photoSource } from '../animal/photo';
import { Spread } from '../lost/Published';
import { placeOf } from '../match/explain';
import { DECISIONS } from '../match/MatchCard';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import { useMedia } from '../shell/useMedia';
import { useRouter } from 'next/navigation';
import styles from './Mine.module.css';
import { StillLooking } from './StillLooking';
import { pendingCount } from './useReports';

/** From here the list and the map stand side by side. */
const SIDE_BY_SIDE = '(min-width: 1140px)';

interface Props {
  report: OwnerLostReport;
  /** Any other animal also missing. */
  others: OwnerLostReport[];
  matches: OwnerMatch[] | undefined;
  error: unknown;
  onRetry: () => void;
  onReport: (report: OwnerLostReport) => void;
  view: 'list' | 'map';
  onView: (view: 'list' | 'map') => void;
  at: (query: string) => string;
}

/** What a sighting in the list says next to its time. */
function timeKey({ contactRequest, shelterClaim, sighting }: OwnerMatch) {
  if (shelterClaim) return `claimAt.${shelterClaim.state}` as const;
  if (contactRequest?.state === 'WAITING') return 'askedAt' as const;
  if (sighting.shelter) return 'shelterAt' as const;
  return sighting.inCustody ? ('heldAt' as const) : ('seenAt' as const);
}

export function Overview(props: Props) {
  const { report, others, matches, error, onRetry, onReport, view, onView, at } = props;
  const t = useTranslations('mine');
  const routes = useRoutes();
  const router = useRouter();
  const errorText = useErrorText();
  const when = useWhen();
  const locale = useLocale();
  const [spreading, setSpreading] = useState(false);
  const wide = useMedia(SIDE_BY_SIDE);
  const name = report.name ?? t('yourAnimal');
  const [photo] = report.photos;
  const pending = matches ? pendingCount(matches) : 0;

  const items: MapItem[] = [
    ...(report.location
      ? [
          {
            id: 'report',
            point: report.location,
            status: 'lost' as const,
            name,
            species: report.species,
            photo: photo && photoSource(photo, 'thumb'),
            tag: report.lostAt ? when.short(report.lostAt, report.location) : undefined,
          },
        ]
      : []),
    ...(matches ?? []).flatMap(({ id, sighting }) =>
      sighting.location
        ? [
            {
              id,
              point: sighting.location,
              status: sighting.inCustody ? ('inCustody' as const) : ('seen' as const),
              name: sighting.areaLabel ?? t('sighting'),
              species: sighting.species,
              photo: sighting.photo ? photoSource(sighting.photo, 'thumb') : undefined,
              tag: when.short(sighting.occurredAt, sighting.location),
            },
          ]
        : [],
    ),
  ];

  const sightings =
    error !== undefined && !matches ? (
      <ErrorState
        title={t('sightingsFailed')}
        body={errorText(error)}
        retryLabel={t('retry')}
        onRetry={onRetry}
      />
    ) : !matches ? (
      <LoadingList message={t('loading')} count={2} />
    ) : matches.length === 0 ? (
      <p className={styles.empty}>{t('emptySightings')}</p>
    ) : (
      <ul className={styles.sightings}>
        {matches.map((match) => (
          <li key={match.id} data-pending={match.status === 'PENDING' || undefined}>
            <SightingCard
              place={placeOf(match, locale) ?? t('sighting')}
              time={t(timeKey(match), {
                time: when.short(match.sighting.occurredAt, match.sighting.location),
              })}
              status={DECISIONS[match.status] ?? 'pending'}
              score={match.score}
              photo={match.sighting.photo ? photoSource(match.sighting.photo, 'thumb') : undefined}
              href={at(`&match=${match.id}`)}
            />
          </li>
        ))}
      </ul>
    );

  const map = (
    <div className={styles.places}>
      <div className={styles.map}>
        <MapView
          label={t('mapLabel', { name })}
          items={items}
          center={report.location ?? { lat: 40.1, lng: -3.6 }}
          zoom={13}
          onSelect={(id) => {
            if (id !== 'report') router.push(at(`&match=${id}`));
          }}
        />
      </div>
      <p className={styles.note}>
        <Clock weight="bold" aria-hidden="true" />
        {t('mapNote')}
      </p>
    </div>
  );

  const actions = (
    <div className={styles.actions}>
      <ButtonLink
        inline={wide}
        variant="secondary"
        icon={<CheckCircle weight="bold" aria-hidden="true" />}
        href={at('&close=1')}
      >
        {t('found', { name })}
      </ButtonLink>
      <Button
        inline={wide}
        variant={wide ? 'secondary' : 'text'}
        icon={<Printer weight="bold" aria-hidden="true" />}
        aria-expanded={spreading}
        onClick={() => setSpreading(!spreading)}
      >
        {t('spread')}
      </Button>
      {!wide && spreading && <Spread report={report} />}
      <ButtonLink
        inline={wide}
        variant={wide ? 'secondary' : 'text'}
        icon={<PencilSimple weight="bold" aria-hidden="true" />}
        href={at('&edit=1')}
      >
        {t('edit')}
      </ButtonLink>
      {others.map((other) => (
        <ButtonLink
          inline={wide}
          variant="text"
          key={other.id}
          href={`${routes.mine}?report=${other.id}`}
        >
          {t('other', { name: other.name ?? t('yourAnimal') })}
        </ButtonLink>
      ))}
    </div>
  );

  return (
    <div className={styles.overview}>
      <h1>{t('title')}</h1>
      <header className={styles.who}>
        {photo && <Photo {...photoSource(photo)} alt="" className={styles.face} priority />}
        <div>
          {report.status === 'OPEN' && <StatusTag status="lost" sex={report.sex} />}
          <h2>{name}</h2>
          <p className={styles.meta}>
            {!matches
              ? t('counting')
              : matches.length === 0
                ? t('noSightings')
                : t('summary', { total: matches.length, pending })}
          </p>
        </div>
        {wide && actions}
      </header>

      <StillLooking report={report} onChange={onReport} />
      {wide && spreading && (
        <Card className={styles.spread}>
          <Spread report={report} />
        </Card>
      )}

      {wide ? (
        // There is room for both: which one it is and where it was.
        <div className={styles.both}>
          <section aria-labelledby="sightings-title">
            <h2 id="sightings-title">{t('sightings')}</h2>
            {sightings}
          </section>
          {map}
        </div>
      ) : (
        <>
          <Segmented
            label={t('view')}
            options={[
              { value: 'list', label: t('list') },
              { value: 'map', label: t('map') },
            ]}
            value={view}
            onChange={onView}
          />
          {view === 'map' ? map : sightings}
          {actions}
        </>
      )}
    </div>
  );
}

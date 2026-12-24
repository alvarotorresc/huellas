'use client';

// What a marker or a card opens without leaving the map.
import { appConfig } from '@huellas/shared';
import type { PublicLostReport, PublicSighting } from '@huellas/shared';
import { ArrowLeft, Eye, ShareNetwork } from '@phosphor-icons/react/dist/ssr';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import { lostReport, publicSighting } from '../../api/public';
import { Button } from '../../ui/Button';
import { Photo } from '../../ui/Photo';
import { SensitivePhoto } from '../../ui/SensitivePhoto';
import { Skeleton } from '../../ui/Skeleton';
import { StatusTag } from '../../ui/StatusTag';
import { useAnimalText, useWhen } from '../animal/describe';
import { Complain } from '../complaints/Complain';
import { LinkToReport } from '../mine/LinkToReport';
import { photoSource } from '../animal/photo';
import { sightingUrl, useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import { useShare } from '../shell/useShare';
import { useShareMessage } from '../report/share';
import { ShareButton } from '../report/ShareActions';
import { SaveButton } from '../saved/SaveButton';
import styles from './Explore.module.css';

export type Selection = { kind: 'report'; code: string } | { kind: 'sighting'; id: string };

type Loaded =
  | { key: string; report: PublicLostReport }
  | { key: string; sighting: PublicSighting }
  | { key: string; error: unknown };

export function Detail({ selection, onBack }: { selection: Selection; onBack: () => void }) {
  const t = useTranslations('explore');
  const view = useTranslations('sightingView');
  const errorText = useErrorText();
  const [loaded, setLoaded] = useState<Loaded>();
  const [attempt, setAttempt] = useState(0);
  const key = selection.kind === 'report' ? selection.code : selection.id;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const read =
      selection.kind === 'report'
        ? lostReport(selection.code, { signal }).then((report) => ({ key, report }))
        : publicSighting(selection.id, { signal }).then((sighting) => ({ key, sighting }));
    read.then(setLoaded, (error: unknown) => {
      if (!signal.aborted) setLoaded({ key, error });
    });
    return () => controller.abort();
  }, [selection, key, attempt]);

  const current = loaded?.key === key ? loaded : undefined;
  const gone =
    current && 'error' in current && current.error instanceof ApiError
      ? current.error.code === 'NOT_AVAILABLE'
      : false;

  return (
    <div className={styles.detail}>
      <button type="button" className={styles.back} onClick={onBack} data-back>
        <ArrowLeft weight="bold" aria-hidden="true" />
        {t('toList')}
      </button>
      {!current && (
        <div role="status">
          <span className="visually-hidden">{view('loading')}</span>
          <Skeleton className={styles.detailSkeleton} />
        </div>
      )}
      {current && 'error' in current && (
        <div role="alert" className={styles.detailError}>
          <p>{gone ? view('gone') : `${view('failed')} ${errorText(current.error)}`}</p>
          {!gone && (
            <Button variant="secondary" onClick={() => setAttempt((n) => n + 1)}>
              {t('retry')}
            </Button>
          )}
        </div>
      )}
      {current && 'report' in current && <ReportPreview report={current.report} />}
      {current && 'sighting' in current && <SightingBody sighting={current.sighting} />}
    </div>
  );
}

function ReportPreview({ report }: { report: PublicLostReport }) {
  const t = useTranslations('explore');
  const routes = useRoutes();
  const text = useAnimalText();
  const when = useWhen();
  const message = useShareMessage();

  if (report.state !== 'OPEN') {
    return (
      <>
        <h3>{report.name}</h3>
        <Link href={routes.report(report.code)} className={styles.primaryLink}>
          {t('toPage')}
        </Link>
      </>
    );
  }

  const [photo] = report.photos;
  return (
    <>
      {photo && <Photo {...photoSource(photo)} alt="" className={styles.detailPhoto} />}
      <StatusTag status="lost" sex={report.sex} />
      <h3>{text.titleOf(report)}</h3>
      <p>{text.summary(report)}</p>
      <p className={styles.muted}>
        {[report.areaLabel, when.short(report.lostAt, report.location)].filter(Boolean).join('. ')}
      </p>
      <Link href={routes.seenReport(report.code)} className={styles.primaryLink}>
        <Eye weight="bold" aria-hidden="true" />
        {t('seen')}
      </Link>
      <div className={styles.pair}>
        <ShareButton {...message(report)} />
        <SaveButton code={report.code} />
      </div>
      <Link href={routes.report(report.code)} className={styles.pageLink}>
        {t('toPage')}
      </Link>
    </>
  );
}

function SightingBody({ sighting }: { sighting: PublicSighting }) {
  const t = useTranslations('explore');
  const view = useTranslations('sightingView');
  const routes = useRoutes();
  const locale = useLocale();
  const text = useAnimalText();
  const when = useWhen();
  const share = useShare();
  const kind = sighting.inCustody ? 'IN_CUSTODY' : 'SEEN';
  const moment = when.full(sighting.occurredAt, sighting.location);
  const sentences = text.details(sighting);

  return (
    <>
      {sighting.photo &&
        (sighting.photo.sensitive ? (
          <SensitivePhoto {...photoSource(sighting.photo)} alt={view('photo')} />
        ) : (
          <Photo
            {...photoSource(sighting.photo)}
            alt={view('photo')}
            className={styles.detailPhoto}
          />
        ))}
      <StatusTag status={sighting.inCustody ? 'inCustody' : 'seen'} sex={sighting.sex} />
      <h3>{text.titleOf({ species: sighting.species, sex: sighting.sex }, kind)}</h3>
      <p>{[`${text.summary(sighting)}.`, ...sentences].join(' ')}</p>
      {sighting.shelter ? (
        <p>
          {view.rich('heldBy', {
            ...moment,
            name: sighting.shelter.name,
            link: (name) => <Link href={routes.shelter(sighting.shelter!.id)}>{name}</Link>,
          })}
        </p>
      ) : (
        <p>{view(sighting.inCustody ? 'held' : 'seen', { ...moment })}</p>
      )}
      {sighting.comment && (
        <figure className={styles.quote}>
          <figcaption>{view('comment')}</figcaption>
          <blockquote>{sighting.comment}</blockquote>
        </figure>
      )}
      {sighting.marksNote && (
        <p>
          {view('note')}: {sighting.marksNote}
        </p>
      )}
      {sighting.location && (
        <p className={styles.muted}>{[sighting.areaLabel, t('zone')].filter(Boolean).join('. ')}</p>
      )}
      <LinkToReport sighting={sighting} />
      <Button
        variant="secondary"
        icon={<ShareNetwork weight="bold" aria-hidden="true" />}
        onClick={() =>
          void share.share({
            title: appConfig.displayName,
            text: view('shareText'),
            url: sightingUrl(locale, sighting.id),
          })
        }
      >
        {view('share')}
      </Button>
      <p role="status">{share.message}</p>
      <Complain target={{ sightingId: sighting.id }} />
    </>
  );
}

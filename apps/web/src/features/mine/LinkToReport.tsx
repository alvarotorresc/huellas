'use client';

// The owner recognises their animal in a sighting they came across. Linking it
// only puts it on their report; deciding comes after, on its own screen. One that
// does not fit by time or distance is explained first.
import { FILTERS } from '@huellas/shared';
import type { OwnerLostReport, PublicSighting } from '@huellas/shared';
import { LinkSimple } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ApiError } from '../../api/client';
import { proposeMatch, reports } from '../../api/owner';
import { Button } from '../../ui/Button';
import { useSession } from '../account/useSession';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';
import styles from './Mine.module.css';

export function LinkToReport({ sighting }: { sighting: PublicSighting }) {
  const session = useSession();
  const list = useLoad(session ? reports : null);
  const t = useTranslations('link');

  const open = session ? (list.data ?? []).filter((report) => report.status === 'OPEN') : [];
  if (open.length === 0) return null;

  const same = open.filter((report) => report.species === sighting.species);
  if (same.length === 0) {
    return <p className={styles.note}>{t('species', { species: sighting.species })}</p>;
  }
  return (
    <>
      {same.map((report) => (
        <LinkButton key={report.id} report={report} sightingId={sighting.id} />
      ))}
    </>
  );
}

function LinkButton({ report, sightingId }: { report: OwnerLostReport; sightingId: string }) {
  const t = useTranslations('link');
  const routes = useRoutes();
  const router = useRouter();
  const errorText = useErrorText();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  /** Why it does not fit, waiting to hear whether to add it anyway. */
  const [misfits, setMisfits] = useState<string[]>();
  const name = report.name ?? t('yourAnimal');

  const link = async (anyway = false) => {
    setBusy(true);
    setProblem(undefined);
    try {
      const match = await proposeMatch(report.id, sightingId, anyway);
      router.push(`${routes.mine}?report=${report.id}&match=${match.id}`);
    } catch (error) {
      if (error instanceof ApiError && error.code === 'DOES_NOT_FIT') {
        setMisfits(error.details.map((detail) => detail.code));
      } else setProblem(errorText(error));
      setBusy(false);
    }
  };

  if (misfits) {
    return (
      <section className={styles.misfit} aria-label={t('misfitTitle')}>
        <h2>{t('misfitTitle')}</h2>
        <ul role="alert">
          {misfits.includes('BEFORE_LOSS') && <li>{t('beforeLoss', { name })}</li>}
          {misfits.includes('TOO_FAR') && (
            <li>{t('tooFar', { km: FILTERS.maxDistanceMeters / 1000, name })}</li>
          )}
        </ul>
        <p>{t('yourCall')}</p>
        <Button loading={busy} onClick={() => void link(true)}>
          {t('anyway')}
        </Button>
        <Button variant="secondary" onClick={() => setMisfits(undefined)}>
          {t('leave')}
        </Button>
        <p role="alert" className={styles.error}>
          {problem}
        </p>
      </section>
    );
  }
  return (
    <>
      <Button
        loading={busy}
        icon={<LinkSimple weight="bold" aria-hidden="true" />}
        onClick={() => void link()}
      >
        {t('isIt', { name })}
      </Button>
      <p role="alert" className={styles.error}>
        {problem}
      </p>
    </>
  );
}

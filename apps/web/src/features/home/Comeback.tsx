'use client';

// Coming back with something under way: the report of the missing animal and what
// is waiting there, or the one left halfway.
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { isStarted, loadLoss } from '../../drafts/loss-draft';
import { Photo } from '../../ui/Photo';
import { checkSession } from '../account/useSession';
import { photoSource } from '../animal/photo';
import { useMyReport } from '../mine/useMyReport';
import { useRoutes } from '../shell/routes';
import { useHydrated } from '../shell/useHydrated';
import styles from './Home.module.css';

export function Comeback() {
  const ready = useHydrated();
  if (!ready) return null;
  return (
    <>
      <Suspense>
        <GoogleReturn />
      </Suspense>
      <Cards />
    </>
  );
}

function Cards() {
  const t = useTranslations('home');
  const routes = useRoutes();
  const report = useMyReport();
  const [draft] = useState(() => {
    const kept = loadLoss();
    return kept && isStarted(kept) ? kept : null;
  });

  if (report) {
    const name = report.name ?? t('yourAnimal');
    return (
      <section className={styles.comeback} data-comeback aria-labelledby="comeback-title">
        <div className={styles.comebackWho}>
          {report.photo && (
            <Photo
              {...photoSource(report.photo, 'thumb')}
              alt=""
              className={styles.comebackPhoto}
              priority
            />
          )}
          <div>
            <h2 id="comeback-title">{report.name ?? t('yourAnimal')}</h2>
            <p>{t('mineLead', { pending: report.pending, total: report.total })}</p>
            {report.others > 0 && <p>{t('mineOthers', { count: report.others })}</p>}
          </div>
        </div>
        <Link
          href={routes.mine}
          className={styles.comebackAction}
          aria-label={`${t('mineOpen')}: ${name}`}
        >
          {t('mineOpen')}
        </Link>
      </section>
    );
  }

  if (!draft) return null;
  return (
    <section className={styles.comeback} data-comeback aria-labelledby="comeback-title">
      <div className={styles.comebackWho}>
        {draft.photo && (
          <Photo
            src={draft.photo.dataUrl}
            focal={draft.photo.focal}
            alt=""
            className={styles.comebackPhoto}
            priority
          />
        )}
        <div>
          <h2 id="comeback-title">
            {t('draftTitle', { name: draft.values.name.trim() || t('yourAnimal') })}
          </h2>
          <p>{t('draftBody')}</p>
        </div>
      </div>
      <Link href={routes.lost} className={styles.comebackAction}>
        {t('draftGoOn')}
      </Link>
    </section>
  );
}

/** Google brings the person back with a session, or with what went wrong. */
function GoogleReturn() {
  const t = useTranslations('home');
  const params = useSearchParams();
  const came = params.has('google');
  const failed = params.has('authError');

  useEffect(() => {
    if (came) void checkSession();
  }, [came]);

  return failed ? (
    <p className={styles.comeback} role="alert">
      {t('authError')}
    </p>
  ) : null;
}

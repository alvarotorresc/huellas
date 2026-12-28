'use client';

// The page of a shelter or of an animal in adoption, read in the browser: inside
// the packaged app, and for a code typed by hand.
import type { CodeLookup, PublicShelterPage } from '@levy/shared';
import { HouseLine } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useCallback } from 'react';
import { ApiError } from '../../api/client';
import { shelterPage } from '../../api/directory';
import { lookupCode } from '../../api/public';
import { ErrorState, LoadingList } from '../../ui/States';
import { Neutral } from '../report/ReportView';
import { Shell } from '../shell/Shell';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';
import { useRoutes } from '../shell/routes';
import { AdoptionCard } from './AdoptionCard';
import { ShelterView } from './ShelterView';
import styles from './Shelters.module.css';

type Adoption = Extract<CodeLookup, { kind: 'adoption' }>;

function Loaded<Data>({
  load,
  render,
}: {
  load: (signal: AbortSignal) => Promise<Data>;
  render: (data: Data) => React.ReactNode;
}) {
  const t = useTranslations('shelters');
  const errorText = useErrorText();
  const { data, error, reload } = useLoad(load);

  if (data !== undefined) return render(data);
  if (error instanceof ApiError && error.code === 'NOT_AVAILABLE') {
    return <Neutral title={t('goneTitle')} body={t('goneBody')} />;
  }
  return (
    <Shell current="shelters">
      {error === undefined ? (
        <LoadingList message={t('loading')} count={2} />
      ) : (
        <ErrorState
          title={t('failed')}
          body={errorText(error)}
          retryLabel={t('retry')}
          onRetry={reload}
        />
      )}
    </Shell>
  );
}

export function ShelterByQuery({ id }: { id: string }) {
  const load = useCallback((signal: AbortSignal) => shelterPage(id, { signal }), [id]);
  return <Loaded<PublicShelterPage> load={load} render={(page) => <ShelterView page={page} />} />;
}

/** The animal behind an adoption code, and who offers it. */
export function AdoptionByCode({ code }: { code: string }) {
  const t = useTranslations('shelters');
  const routes = useRoutes();
  const load = useCallback(
    async (signal: AbortSignal) => {
      const found = await lookupCode(code, { signal });
      if (found.kind !== 'adoption') throw new ApiError('NOT_AVAILABLE', 404);
      return found;
    },
    [code],
  );
  return (
    <Loaded<Adoption>
      load={load}
      render={({ animal, shelter }) => (
        <Shell current="shelters">
          <div className={styles.sheet}>
            <div className={`${styles.page} ${styles.single}`}>
              <h1 className="visually-hidden">{animal.name ?? animal.code}</h1>
              <Link href={routes.shelter(shelter.id)} className={styles.offeredBy}>
                <HouseLine weight="bold" aria-hidden="true" />
                {t('offeredBy', { name: shelter.name })}
              </Link>
              <AdoptionCard animal={animal} />
            </div>
          </div>
        </Shell>
      )}
    />
  );
}

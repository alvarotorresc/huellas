'use client';

// The page of a shelter or of an animal in adoption, read in the browser: inside
// the packaged app, and for a code typed by hand.
import type { PublicShelterAnimal, PublicShelterPage } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import { useCallback } from 'react';
import { ApiError } from '../../api/client';
import { shelterPage } from '../../api/directory';
import { lookupCode } from '../../api/public';
import { ErrorState, LoadingList } from '../../ui/States';
import { Neutral, ReportFrame } from '../report/ReportView';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';
import { AdoptionCard } from './AdoptionCard';
import { ShelterView } from './ShelterView';
import styles from './Shelters.module.css';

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
    <ReportFrame>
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
    </ReportFrame>
  );
}

export function ShelterByQuery({ id }: { id: string }) {
  const load = useCallback((signal: AbortSignal) => shelterPage(id, { signal }), [id]);
  return <Loaded<PublicShelterPage> load={load} render={(page) => <ShelterView page={page} />} />;
}

/** The animal behind an adoption code. Its shelter is not told by the API. */
export function AdoptionByCode({ code }: { code: string }) {
  const load = useCallback(
    async (signal: AbortSignal) => {
      const found = await lookupCode(code, { signal });
      if (found.kind !== 'adoption') throw new ApiError('NOT_AVAILABLE', 404);
      return found.animal;
    },
    [code],
  );
  return (
    <Loaded<PublicShelterAnimal>
      load={load}
      render={(animal) => (
        <ReportFrame>
          <div className={styles.page}>
            <h1 className="visually-hidden">{animal.name ?? animal.code}</h1>
            <AdoptionCard animal={animal} />
          </div>
        </ReportFrame>
      )}
    />
  );
}

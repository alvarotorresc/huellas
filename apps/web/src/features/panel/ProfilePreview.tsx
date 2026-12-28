'use client';

// The public page of the shelter as it will look, next to the form that changes it.
import type { PublicShelter } from '@levy/shared';
import { CaretDown } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useCallback } from 'react';
import { shelterPage } from '../../api/directory';
import { ErrorState, LoadingList } from '../../ui/States';
import { ShelterSheet } from '../shelters/ShelterView';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';
import { useMedia } from '../shell/useMedia';
import styles from './ProfilePreview.module.css';

/** From here the form and the page stand side by side. */
const BESIDE = '(min-width: 1200px)';

/** What the form changes of the page. */
export type ProfileDraft = Pick<
  PublicShelter,
  | 'name'
  | 'kind'
  | 'address'
  | 'openingHours'
  | 'publicPhone'
  | 'publicEmail'
  | 'description'
  | 'needs'
>;

export function ProfilePreview({ shelterId, draft }: { shelterId: string; draft: ProfileDraft }) {
  const t = useTranslations('panel');
  const errorText = useErrorText();
  const beside = useMedia(BESIDE);
  // Its animals are not in the form: they are those of the page.
  const load = useCallback(
    (signal: AbortSignal) => shelterPage(shelterId, { signal }),
    [shelterId],
  );
  const { data: page, error, reload } = useLoad(load);

  const content = page ? (
    <>
      <p className={styles.note}>{t('profilePreviewNote')}</p>
      {/* A scroll of its own, that the keyboard also reaches. */}
      <div className={styles.window} role="region" aria-label={t('profilePreview')} tabIndex={0}>
        {/* To look at: nothing in it is to be pressed. */}
        <div inert>
          <ShelterSheet page={{ ...page, shelter: { ...page.shelter, ...draft } }} preview />
        </div>
      </div>
    </>
  ) : error !== undefined ? (
    <ErrorState
      title={t('profilePreviewFailed')}
      body={errorText(error)}
      retryLabel={t('retry')}
      onRetry={reload}
    />
  ) : (
    <LoadingList message={t('loading')} count={1} />
  );

  return beside ? (
    <section className={styles.preview} aria-labelledby="profile-preview-title">
      <h2 id="profile-preview-title">{t('profilePreview')}</h2>
      {content}
    </section>
  ) : (
    <details className={styles.preview}>
      <summary>
        {t('profilePreview')}
        <CaretDown weight="bold" aria-hidden="true" />
      </summary>
      {content}
    </details>
  );
}

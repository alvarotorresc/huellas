'use client';

// Associations asking to publish as shelters, the longest waiting first, with what
// is needed to check them by hand.
import type { Verification } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';
import { approveVerification, rejectVerification, verificationQueue } from '../../api/admin';
import { isContentChanged } from '../../api/client';
import { Button } from '../../ui/Button';
import { LoadingList } from '../../ui/States';
import { mapsUrl } from '../shelters/ShelterView';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';
import styles from './Admin.module.css';
import { Confirm } from './Confirm';
import { Failure } from './Failure';
import { dateTime } from './when';

export function Verifications() {
  const t = useTranslations('admin');
  const load = useCallback((signal: AbortSignal) => verificationQueue(signal), []);
  const { data, error, reload, set } = useLoad(load);
  const [done, setDone] = useState<string>();

  return (
    <>
      <h1>{t('verifications.title')}</h1>
      <p role="status" className={styles.done}>
        {done}
      </p>
      {error !== undefined && !data ? (
        <Failure error={error} onRetry={reload} />
      ) : !data ? (
        <LoadingList message={t('loading')} count={2} />
      ) : data.length === 0 ? (
        <p>{t('verifications.empty')}</p>
      ) : (
        <ul className={styles.cards}>
          {data.map((request) => (
            <li key={request.id}>
              <Request
                request={request}
                onStale={reload}
                onDone={(message) => {
                  setDone(message);
                  set(data.filter((each) => each.id !== request.id));
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

const external = { target: '_blank', rel: 'noreferrer noopener' } as const;

function Request({
  request,
  onDone,
  onStale,
}: {
  request: Verification;
  onDone: (message: string) => void;
  /** What is on screen is no longer what there is. */
  onStale: () => void;
}) {
  const t = useTranslations('admin');
  const errorText = useErrorText();
  const [chosen, setChosen] = useState<'approve' | 'reject'>();
  /** What had been read when "approve" was pressed: a later read does not count. */
  const [seen, setSeen] = useState(request.version);
  const [stale, setStale] = useState<unknown>();
  /** A change asked by a shelter already verified carries how it is today. */
  const { current } = request;
  const name = current?.name ?? request.organisationName;
  const links = [request.website, ...request.socialLinks].filter((each): each is string => !!each);

  return (
    <article className={styles.block} aria-label={name}>
      <h2>{name}</h2>
      {current && <p className={styles.state}>{t('verifications.isChange')}</p>}
      <p className={styles.muted}>
        {t(`verifications.kind.${request.organisationKind}`)}.{' '}
        {t('queue.since', { date: dateTime(request.createdAt) })}
      </p>
      {current && (
        <dl className={styles.facts}>
          {(
            [
              ['name', current.name, request.organisationName],
              [
                'kind',
                t(`verifications.kind.${current.kind}`),
                t(`verifications.kind.${request.organisationKind}`),
              ],
              ['publicEmail', current.publicEmail, request.contactEmail],
              ['publicPhone', current.publicPhone, request.contactPhone],
            ] as const
          )
            .filter(([, now, next]) => now !== next)
            .map(([field, now, next]) => (
              <div key={field}>
                <dt>{t(`field.${field}`)}</dt>
                <dd>
                  {t('verifications.change', {
                    now: now ?? t('verifications.none'),
                    next: next ?? t('verifications.none'),
                  })}
                </dd>
              </div>
            ))}
        </dl>
      )}
      <dl className={styles.facts}>
        <div>
          <dt>{t('field.taxId')}</dt>
          <dd>{request.taxId ?? t('verifications.none')}</dd>
        </div>
        <div>
          <dt>{t('field.address')}</dt>
          <dd>
            <a href={mapsUrl(request.location)} {...external}>
              {request.address}
            </a>
          </dd>
        </div>
        <div>
          <dt>{t('field.contactEmail')}</dt>
          <dd>
            <a href={`mailto:${request.contactEmail}`}>{request.contactEmail}</a>
          </dd>
        </div>
        {request.contactPhone && (
          <div>
            <dt>{t('field.contactPhone')}</dt>
            <dd>
              <a href={`tel:${request.contactPhone}`}>{request.contactPhone}</a>
            </dd>
          </div>
        )}
        <div>
          <dt>{t('verifications.links')}</dt>
          <dd>
            {links.length === 0
              ? t('verifications.none')
              : links.map((link) => (
                  <a key={link} href={link} {...external} className={styles.url}>
                    {link}
                  </a>
                ))}
          </dd>
        </div>
      </dl>

      <p role="alert" className={styles.problem}>
        {stale === undefined ? '' : errorText(stale)}
      </p>

      {chosen === 'approve' ? (
        <Confirm
          title={t('verifications.approveTitle', { name })}
          effects={t(current ? 'verifications.changeEffects' : 'verifications.approveEffects')}
          confirmLabel={t(current ? 'verifications.changeConfirm' : 'verifications.approveConfirm')}
          onConfirm={async () => {
            try {
              await approveVerification(request.id, seen);
            } catch (error) {
              if (!isContentChanged(error)) throw error;
              setChosen(undefined);
              setStale(error);
              onStale();
              return;
            }
            onDone(t(current ? 'verifications.changed' : 'verifications.approved', { name }));
          }}
          onCancel={() => setChosen(undefined)}
        />
      ) : chosen === 'reject' ? (
        <Confirm
          title={t('verifications.rejectTitle', { name })}
          effects={t(current ? 'verifications.keepEffects' : 'verifications.rejectEffects')}
          note={{ label: t('verifications.reason'), hint: t('verifications.reasonHint') }}
          confirmLabel={t('verifications.rejectConfirm')}
          onConfirm={async (reason) => {
            await rejectVerification(request.id, reason);
            onDone(t('verifications.rejected', { name }));
          }}
          onCancel={() => setChosen(undefined)}
        />
      ) : (
        <div className={styles.choices}>
          <Button
            variant="secondary"
            onClick={() => {
              setSeen(request.version);
              setStale(undefined);
              setChosen('approve');
            }}
          >
            {t('verifications.approve')}
          </Button>
          <Button variant="secondary" onClick={() => setChosen('reject')}>
            {t('verifications.reject')}
          </Button>
        </div>
      )}
    </article>
  );
}

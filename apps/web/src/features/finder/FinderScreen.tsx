'use client';

// Whoever saw an animal answers a family from the link of an email, without an
// account and maybe without knowing what this is: who asks and what each answer
// does come before anything else, and the answers stay in reach.
import { appConfig } from '@huellas/shared';
import type { ContactUndo, FinderContact, OpenPublicLostReport } from '@huellas/shared';
import { Check, X } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/client';
import { answerContactRequest, takeContactBack, viewContactRequest } from '../../api/finder';
import { Button } from '../../ui/Button';
import { ChipGroup } from '../../ui/ChipGroup';
import { MoneyNotice } from '../../ui/Notice';
import { Photo } from '../../ui/Photo';
import { SensitivePhoto } from '../../ui/SensitivePhoto';
import { ErrorState, LoadingList } from '../../ui/States';
import { useAnimalText, useWhen } from '../animal/describe';
import { photoSource } from '../animal/photo';
import { FlowFrame } from '../shell/FlowFrame';
import { LinkScreen } from '../shell/LinkScreen';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';
import styles from './Finder.module.css';

type Reason = NonNullable<ContactUndo['reason']>;
/** The likeliest first: it was simply not their animal. */
const REASONS: readonly Reason[] = ['OTHER', 'SCAM', 'ANIMAL_FOR_SALE', 'INAPPROPRIATE', 'SPAM'];
/** Where the link stands, read from what the API says can still be done. */
type Stage = 'ask' | 'gave' | 'confirmed' | 'withdrawn' | 'declined' | 'over' | 'undone';

function stageOf({ canAnswer, answer, confirmed, canUndo }: FinderContact): Stage {
  if (canAnswer) return 'ask';
  if (answer !== null) return answer ? 'gave' : 'declined';
  if (confirmed) return 'confirmed';
  // Taken back by the family: it can still be reported.
  return canUndo ? 'withdrawn' : 'over';
}

export function FinderScreen({ token }: { token: string }) {
  const t = useTranslations('finder');
  const routes = useRoutes();
  const errorText = useErrorText();
  const shell = useTranslations('shell');
  const load = useCallback(() => viewContactRequest(token), [token]);
  const { data, error, reload, set } = useLoad(load);
  const [undone, setUndone] = useState(false);
  const [busy, setBusy] = useState<'yes' | 'no' | 'undo' | null>(null);
  const [problem, setProblem] = useState<string>();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const actedRef = useRef(false);

  const stage = data ? (undone ? 'undone' : stageOf(data)) : null;

  // After an answer the screen says something else: the reader is taken to it.
  useEffect(() => {
    if (!actedRef.current) return;
    titleRef.current?.focus();
    window.scrollTo(0, 0);
  }, [stage]);

  const act = async (kind: 'yes' | 'no' | 'undo', work: () => Promise<FinderContact>) => {
    setBusy(kind);
    setProblem(undefined);
    try {
      const next = await work();
      actedRef.current = true;
      set(next);
      if (kind === 'undo') setUndone(true);
    } catch (failure) {
      // Somebody else, or time, got there first: the screen is read again.
      if (failure instanceof ApiError && failure.code === 'CONTACT_REQUEST_CLOSED') reload();
      else setProblem(errorText(failure));
    } finally {
      setBusy(null);
    }
  };

  const expired = error instanceof ApiError && error.code === 'LINK_EXPIRED';
  const report = data?.report ?? null;
  const open = report?.state === 'OPEN' ? report : null;
  const name = report?.name;

  const heading = (): string => {
    if (expired) return t('expiredTitle');
    switch (stage) {
      case 'ask':
        return name ? t('askTitle', { name }) : t('askTitleUnnamed');
      case 'confirmed':
        return name ? t('confirmedTitle', { name }) : t('confirmedTitleUnnamed');
      case null:
        return error ? t('errorHeading') : t('opening');
      default:
        return t(`${stage}Title`);
    }
  };

  if (expired) {
    return (
      <FlowFrame>
        <LinkScreen title={heading()} cast={[{ character: 'loafcat' }]}>
          <p>{t('expiredBody')}</p>
        </LinkScreen>
      </FlowFrame>
    );
  }

  const shown = stage !== 'undone' && stage !== 'declined' ? open : null;

  return (
    <FlowFrame wide={shown !== null}>
      <div className={styles.page} data-animal={shown ? '' : undefined}>
        <div className={styles.head}>
          <p className={styles.about}>{t('about', { brand: appConfig.displayName })}</p>
          <h1 ref={titleRef} tabIndex={-1}>
            {heading()}
          </h1>
          {stage === 'ask' && (
            <>
              <p>{t('askWhy', { species: open?.species ?? 'other' })}</p>
              <ul className={styles.means}>
                <li>
                  <Check weight="bold" aria-hidden="true" />
                  {t('yesMeans')}
                </li>
                <li>
                  <X weight="bold" aria-hidden="true" />
                  {t('noMeans')}
                </li>
              </ul>
            </>
          )}
          {stage && stage !== 'ask' && <p role="status">{t(`${stage}Body`)}</p>}
        </div>

        {shown && <Animal report={shown} />}

        {!data && !error && <LoadingList message={t('opening')} count={1} />}
        {!data && error !== undefined && (
          <ErrorState
            title={t('failed')}
            body={errorText(error)}
            retryLabel={t('retry')}
            onRetry={reload}
          />
        )}

        <div className={styles.body}>
          {stage === 'ask' && data?.expiresAt && <Deadline at={data.expiresAt} />}
          {stage && stage !== 'undone' && data?.canUndo && (
            <TakeBack
              busy={busy === 'undo'}
              onConfirm={(reason) => void act('undo', () => takeContactBack(token, reason))}
            />
          )}
          {(stage === 'ask' || stage === 'gave' || stage === 'confirmed') && <MoneyNotice />}
          {stage !== 'ask' && (
            <p role="alert" className={styles.problem}>
              {problem}
            </p>
          )}
          {open && (
            <Link href={routes.report(open.code)} className={styles.link}>
              {t('seeReport')}
            </Link>
          )}
          {stage && stage !== 'ask' && (
            <Link href={routes.home} className={styles.link}>
              {shell('home')}
            </Link>
          )}
        </div>

        {stage === 'ask' && (
          <div className={styles.answers}>
            <p role="alert" className={styles.problem}>
              {problem}
            </p>
            <Button
              loading={busy === 'yes'}
              loadingLabel={t('saving')}
              disabled={busy === 'no'}
              onClick={() => void act('yes', () => answerContactRequest(token, true))}
            >
              {t('yes')}
            </Button>
            <Button
              variant="secondary"
              loading={busy === 'no'}
              loadingLabel={t('saving')}
              disabled={busy === 'yes'}
              onClick={() => void act('no', () => answerContactRequest(token, false))}
            >
              {t('no')}
            </Button>
          </div>
        )}
      </div>
    </FlowFrame>
  );
}

/** The photos to compare with the animal they saw, and where it was lost. */
function Animal({ report }: { report: OpenPublicLostReport }) {
  const t = useTranslations('finder');
  const page = useTranslations('report');
  const animal = useAnimalText();
  const when = useWhen();
  const [main, ...others] = report.photos;
  const moment = when.full(report.lostAt, report.location);

  return (
    <section className={styles.animal} aria-labelledby="finder-animal">
      <h2 id="finder-animal">{t('compare')}</h2>
      {main &&
        (main.sensitive ? (
          <SensitivePhoto {...photoSource(main, 'full')} alt={t('photoAlt', { index: 1 })} />
        ) : (
          <Photo
            {...photoSource(main, 'full')}
            alt={t('photoAlt', { index: 1 })}
            className={styles.hero}
            priority
          />
        ))}
      {others.length > 0 && (
        <ul className={styles.others}>
          {others.map((photo, index) => (
            <li key={photo.id}>
              <Photo {...photoSource(photo)} alt={t('photoAlt', { index: index + 2 })} />
            </li>
          ))}
        </ul>
      )}
      <p>{[`${animal.summary(report)}.`, ...animal.details(report)].join(' ')}</p>
      <p>
        {report.areaLabel
          ? page('lostLine', { ...moment, area: report.areaLabel })
          : page('lostLineNoArea', { ...moment })}
      </p>
    </section>
  );
}

function Deadline({ at }: { at: string }) {
  const t = useTranslations('finder');
  const when = useWhen();

  return <p className={styles.quiet}>{t('until', { day: when.full(at).day })}</p>;
}

/** Taking a confirmation back also reports the report, so it is said and asked twice. */
function TakeBack({ busy, onConfirm }: { busy: boolean; onConfirm: (reason?: Reason) => void }) {
  const t = useTranslations('finder');
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState<Reason>();

  if (!asking) {
    return (
      <Button variant="secondary" onClick={() => setAsking(true)}>
        {t('undo')}
      </Button>
    );
  }

  return (
    <section className={styles.takeBack} aria-labelledby="finder-undo">
      <h2 id="finder-undo">{t('undoTitle')}</h2>
      <p>{t('undoBody')}</p>
      <ChipGroup
        label={t('reason')}
        showLabel
        value={reason}
        onChange={setReason}
        options={REASONS.map((value) => ({
          value,
          label: t(`reasons.${value}`),
        }))}
      />
      <Button loading={busy} loadingLabel={t('undoing')} onClick={() => onConfirm(reason)}>
        {t('undoConfirm')}
      </Button>
      <Button variant="text" onClick={() => setAsking(false)}>
        {t('undoCancel')}
      </Button>
    </section>
  );
}

'use client';

// The reminder of a report and the notice that it was put away, answered from the
// link of the email: still looking or publish it again, in one tap and without
// signing in. Closing it asks for the account, which the link does not give. No
// drawing stands next to a report that is over, for the animal may not be back.
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { ApiError } from '../../api/client';
import { lostReport } from '../../api/public';
import { keepReport, viewReportLink } from '../../api/report-links';
import { useFeedback } from '../../platform/FeedbackContext';
import { Button } from '../../ui/Button';
import { Photo } from '../../ui/Photo';
import { ErrorState, LoadingList } from '../../ui/States';
import { photoSource } from '../animal/photo';
import { releaseFragment } from '../manage/held-link';
import styles from '../manage/Manage.module.css';
import { FlowFrame } from '../shell/FlowFrame';
import { LinkScreen } from '../shell/LinkScreen';
import type { CastMember } from '../shell/LinkScreen';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';

/** Somebody is still looking: she is all ears. */
const LOOKING: readonly CastMember[] = [
  { character: 'podenco', mood: 'attentive', look: [0, 0.9] },
];
const BACK_ON: readonly CastMember[] = [
  { character: 'mongrel', mood: 'happy', look: [0.4, 0.8] },
  { character: 'podenco', mood: 'happy', look: [-0.4, 0.8] },
];
const ASLEEP: readonly CastMember[] = [{ character: 'loafcat' }];

export function ReportLinkScreen({ token }: { token: string }) {
  const t = useTranslations('reportLink');
  const page = useTranslations('report');
  const routes = useRoutes();
  const errorText = useErrorText();
  const { vibrate } = useFeedback();
  const load = useCallback(() => viewReportLink(token), [token]);
  const { data, error, reload, set } = useLoad(load);
  const [done, setDone] = useState<'renewed' | 'reopened'>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  const expired = error instanceof ApiError && error.code === 'LINK_EXPIRED';
  const name = data?.name;

  const keep = async () => {
    const kind = data!.action === 'REOPEN' ? 'reopened' : 'renewed';
    setBusy(true);
    setProblem(undefined);
    try {
      const next = await keepReport(token);
      vibrate('success');
      releaseFragment();
      setDone(kind);
      set(next);
    } catch (failure) {
      // What could be done a moment ago may not be any more.
      setProblem(errorText(failure));
      reload();
    } finally {
      setBusy(false);
    }
  };

  const heading = (): string => {
    if (expired) return t('expiredTitle');
    if (done) return t(`${done}Title`);
    if (!data) return t(error ? 'errorHeading' : 'opening');
    const who = { name: name ?? '', named: name ? 'yes' : 'no', species: data.species };
    if (data.action === 'RENEW') return t('renewTitle', who);
    if (data.action === 'REOPEN') return t('reopenTitle', who);
    return t(data.status === 'CLOSED' ? 'closedTitle' : 'overTitle');
  };

  // The face of who is being looked for, when its page still shows one.
  const code = data?.code;
  const loadFace = useCallback(
    async (signal: AbortSignal) => {
      const found = await lostReport(code!, { signal });
      return found.state === 'OPEN' ? found.photos.find((photo) => !photo.sensitive) : undefined;
    },
    [code],
  );
  const { data: face } = useLoad(code ? loadFace : null);

  const body = () => {
    if (done) return <p role="status">{t(`${done}Body`)}</p>;
    if (expired) return <p>{t('expiredBody')}</p>;
    if (!data) return null;
    if (data.action) return <p>{t(data.action === 'RENEW' ? 'renewBody' : 'reopenBody')}</p>;
    return <p>{t(data.status === 'CLOSED' ? 'closedBody' : 'overBody')}</p>;
  };

  const cast = () => {
    if (done) return BACK_ON;
    if (expired) return ASLEEP;
    return data?.action ? LOOKING : undefined;
  };

  const refusal = (
    <p role="alert" className={styles.problem}>
      {problem}
    </p>
  );

  const actions = () => {
    if (!data && !error) return <LoadingList message={t('opening')} count={1} />;
    if (!data && !expired) {
      return (
        <ErrorState
          title={t('failed')}
          body={errorText(error)}
          retryLabel={t('retry')}
          onRetry={reload}
        />
      );
    }
    if (expired || done || !data?.action) {
      return (
        <>
          <Link href={routes.mine} className={styles.main}>
            {t('toMine')}
          </Link>
          {refusal}
        </>
      );
    }
    return (
      <>
        <Button loading={busy} loadingLabel={t('saving')} onClick={() => void keep()}>
          {t(data.action === 'RENEW' ? 'renew' : 'reopen')}
        </Button>
        {data.action === 'RENEW' && (
          <>
            <Link href={`${routes.mine}?code=${data.code}&close=1`} className={styles.other}>
              {t('close')}
            </Link>
            <p className={styles.quiet}>{t('closeNeedsAccount')}</p>
          </>
        )}
        {refusal}
        <Link href={routes.report(data.code)} className={styles.link}>
          {t('seeReport')}
        </Link>
      </>
    );
  };

  return (
    <FlowFrame>
      <LinkScreen
        title={heading()}
        photo={
          face &&
          data &&
          (done || data.action) && (
            <Photo
              {...photoSource(face)}
              alt={page('photoAlt', { name: data.name ?? data.code })}
              priority
            />
          )
        }
        cast={cast()}
        actions={actions()}
      >
        {body()}
      </LinkScreen>
    </FlowFrame>
  );
}

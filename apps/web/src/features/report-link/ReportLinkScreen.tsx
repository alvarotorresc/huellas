'use client';

// The reminder of a report and the notice that it was put away, answered from the
// link of the email: still looking or publish it again, in one tap and without
// signing in. Closing it asks for the account, which the link does not give.
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { ApiError } from '../../api/client';
import { keepReport, viewReportLink } from '../../api/report-links';
import { useFeedback } from '../../platform/FeedbackContext';
import { Button } from '../../ui/Button';
import { ErrorState, LoadingList } from '../../ui/States';
import { releaseFragment } from '../manage/held-link';
import styles from '../manage/Manage.module.css';
import { FlowFrame } from '../shell/FlowFrame';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';

export function ReportLinkScreen({ token }: { token: string }) {
  const t = useTranslations('reportLink');
  const shell = useTranslations('shell');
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

  const body = () => {
    if (done) return <p role="status">{t(`${done}Body`)}</p>;
    if (!data) return null;
    if (data.action) return <p>{t(data.action === 'RENEW' ? 'renewBody' : 'reopenBody')}</p>;
    return <p>{t(data.status === 'CLOSED' ? 'closedBody' : 'overBody')}</p>;
  };

  return (
    <FlowFrame>
      <div className={styles.head} data-surface="block">
        <h1>{heading()}</h1>
      </div>
      {!data && !error && <LoadingList message={t('opening')} count={1} />}
      {!data && error !== undefined && !expired && (
        <ErrorState
          title={t('failed')}
          body={errorText(error)}
          retryLabel={t('retry')}
          onRetry={reload}
        />
      )}
      <div className={styles.body}>
        {expired ? <p>{t('expiredBody')}</p> : body()}
        {data?.action && !done && (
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
          </>
        )}
        <p role="alert" className={styles.problem}>
          {problem}
        </p>
        {data && (
          <Link href={routes.report(data.code)} className={styles.link}>
            {t('seeReport')}
          </Link>
        )}
        {(done || expired || (data && !data.action)) && (
          <Link href={routes.mine} className={styles.link}>
            {t('toMine')}
          </Link>
        )}
      </div>
      <Link href={routes.home} className={styles.home}>
        {shell('home')}
      </Link>
    </FlowFrame>
  );
}

'use client';

// The report of the animal that is missing: its sightings, one of them, its
// details and the way to close it. Each is told apart by the address, so that the
// back button works and the packaged app needs no more pages.
import type { OwnerLostReport } from '@huellas/shared';
import { Bell, CheckCircle, PencilSimple, Phone, Printer } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { ButtonLink } from '../../ui/Button';
import { OfflineBanner, ErrorState, LoadingList } from '../../ui/States';
import { PageHead } from '../../ui/PageHead';
import { SignedOut } from '../account/SignedOut';
import { SignIn } from '../account/SignIn';
import { useSession } from '../account/useSession';
import { FlowFrame } from '../shell/FlowFrame';
import { Shell } from '../shell/Shell';
import { WholeFrame } from '../shell/WholeFrame';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import { useOnline } from '../shell/useMedia';
import { CloseReport } from './CloseReport';
import { CameHome } from './CameHome';
import { ClosedQuietly } from './ClosedQuietly';
import { EditReport } from './EditReport';
import { MatchScreen } from './MatchScreen';
import { MineExample } from './MineExample';
import styles from './Mine.module.css';
import { Overview } from './Overview';
import { keepMyReport, summaryOf } from './useMyReport';
import { chosenReport, useMatches, useReports } from './useReports';

export function MineScreen() {
  const t = useTranslations('mine');
  const routes = useRoutes();
  const router = useRouter();
  const params = useSearchParams();
  const session = useSession();
  const online = useOnline();
  const errorText = useErrorText();
  const list = useReports(Boolean(session));
  const report = list.data && chosenReport(list.data, params.get('report'), params.get('code'));
  const matches = useMatches(report?.id);
  // The tab and the home screen show what was last seen here.
  useEffect(() => {
    if (!list.data || !matches.data || report?.status !== 'OPEN') return;
    const open = list.data.filter((each) => each.status === 'OPEN').length;
    keepMyReport(summaryOf(report, matches.data, open));
  }, [list.data, matches.data, report]);
  /** It has just been closed here: the moment to say so, once. */
  const [justClosed, setJustClosed] = useState<string>();

  const at = (query: string) => `${routes.mine}?report=${report!.id}${query}`;
  const replaceReport = (next: OwnerLostReport) =>
    list.set(list.data!.map((each) => (each.id === next.id ? next : each)));

  const frame = (children: ReactNode, current = true) => (
    <Shell current={current ? 'mine' : undefined}>
      {!online && <OfflineBanner />}
      {children}
    </Shell>
  );

  if (session === null) {
    return frame(
      <SignedOut
        title={t('title')}
        lead={t('why')}
        example={<MineExample />}
        lively
        gains={{
          title: t('gainsTitle'),
          items: [
            { icon: Bell, tone: 'amber', text: t('gains.see') },
            { icon: Phone, text: t('gains.phone') },
            { icon: PencilSimple, text: t('gains.edit') },
            { icon: Printer, text: t('gains.poster') },
            { icon: CheckCircle, tone: 'green', text: t('gains.close') },
          ],
        }}
        steps={[t('steps.publish'), t('steps.email'), t('steps.enter')]}
        returning={params.size > 0}
      >
        <h3>{t('notYet')}</h3>
        <ButtonLink href={routes.lost}>{t('lost')}</ButtonLink>
        <h3>{t('already')}</h3>
        {/* The link of the email comes back to the same report. */}
        <SignIn
          returnTo={params.size ? `${routes.mine}?${params.toString()}` : routes.mine}
          note={t('sameEmail')}
          quiet
        />
      </SignedOut>,
    );
  }
  if (list.error && !list.data) {
    return frame(
      <ErrorState
        title={t('failed')}
        body={errorText(list.error)}
        retryLabel={t('retry')}
        onRetry={list.reload}
      />,
    );
  }
  if (!list.data) return frame(<LoadingList message={t('loading')} />);

  if (!report) {
    return frame(
      <>
        <PageHead title={t('title')}>
          <strong>{t('noneTitle')}</strong> {t('noneLead')}
        </PageHead>
        <div className={styles.none}>
          <ButtonLink inline href={routes.lost}>
            {t('lost')}
          </ButtonLink>
          <ButtonLink inline variant="secondary" href={routes.animals}>
            {t('animals')}
          </ButtonLink>
        </div>
      </>,
      false,
    );
  }

  if (report.status === 'CLOSED') {
    return report.closeReason === 'FOUND' ? (
      <Shell>
        <CameHome report={report} celebrate={justClosed === report.id} />
      </Shell>
    ) : (
      <FlowFrame>
        <ClosedQuietly report={report} />
      </FlowFrame>
    );
  }

  if (params.has('close')) {
    const other = params.get('close') === 'other';
    const Around = other ? FlowFrame : WholeFrame;
    return (
      <Around>
        <CloseReport
          report={report}
          matches={matches.data ?? []}
          other={other}
          onOther={() => router.push(at('&close=other'))}
          onKeep={() => router.push(at(''))}
          onClosed={(closed) => {
            setJustClosed(closed.id);
            keepMyReport(null);
            replaceReport(closed);
            router.replace(at(''));
          }}
        />
      </Around>
    );
  }

  if (params.has('edit')) {
    return (
      <WholeFrame>
        <EditReport report={report} onSaved={replaceReport} onBack={() => router.push(at(''))} />
      </WholeFrame>
    );
  }

  const matchId = params.get('match');
  if (matchId) {
    return (
      <WholeFrame>
        <MatchScreen
          report={report}
          matches={matches.data}
          error={matches.error}
          matchId={matchId}
          onRetry={matches.reload}
          onMatches={matches.set}
          onBack={() => router.push(at(''))}
          onClose={() => router.push(at('&close=1'))}
          at={at}
        />
      </WholeFrame>
    );
  }

  return frame(
    <Overview
      report={report}
      others={list.data.filter((each) => each.status === 'OPEN' && each.id !== report.id)}
      matches={matches.data}
      error={matches.error}
      onRetry={matches.reload}
      onReport={replaceReport}
      view={params.get('view') === 'map' ? 'map' : 'list'}
      onView={(view) => router.replace(at(view === 'map' ? '&view=map' : ''))}
      at={at}
    />,
  );
}

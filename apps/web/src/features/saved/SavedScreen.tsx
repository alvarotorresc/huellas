'use client';

// What somebody is keeping an eye on. A report that ended stays with how it ended
// until it is taken off.
import type { SavedReportDto } from '@huellas/shared';
import { BookmarkSimple, Trash } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useState } from 'react';
import { savedReports, saveReport, unsaveReport } from '../../api/saved';
import { ButtonLink } from '../../ui/Button';
import { Block, Question } from '../../ui/Block';
import { ReportCard } from '../../ui/ReportCard';
import { ErrorState, LoadingList } from '../../ui/States';
import { SignIn } from '../account/SignIn';
import { useSession } from '../account/useSession';
import { useAnimalText, useWhen } from '../animal/describe';
import { photoSource } from '../animal/photo';
import { useRoutes } from '../shell/routes';
import { Shell } from '../shell/Shell';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';
import styles from './Saved.module.css';

export function SavedScreen() {
  const t = useTranslations('saved');
  const routes = useRoutes();
  const router = useRouter();
  const session = useSession();
  const errorText = useErrorText();
  const add = useSearchParams().get('add');
  const [problem, setProblem] = useState<string>();

  // Coming from a report without a session, it is saved once signed in.
  const load = useCallback(
    async (signal: AbortSignal) => {
      if (add) {
        await saveReport(add).catch((error: unknown) => setProblem(errorText(error)));
        router.replace(routes.saved);
      }
      return savedReports(signal);
    },
    [add, errorText, routes.saved, router],
  );
  const list = useLoad(session ? load : null);

  const remove = async (code: string) => {
    setProblem(undefined);
    try {
      await unsaveReport(code);
      list.set(list.data!.filter((each) => each.report.code !== code));
    } catch (error) {
      setProblem(errorText(error));
    }
  };

  let body;
  if (session === null) {
    body = <SignIn returnTo={add ? `${routes.saved}?add=${add}` : routes.saved} />;
  } else if (list.error && !list.data) {
    body = (
      <ErrorState
        title={t('failed')}
        body={errorText(list.error)}
        retryLabel={t('retry')}
        onRetry={list.reload}
      />
    );
  } else if (!list.data) {
    body = <LoadingList message={t('loading')} count={2} />;
  } else if (list.data.length === 0) {
    body = (
      <>
        <p>{t('empty')}</p>
        <ButtonLink href={routes.explore}>{t('seeMap')}</ButtonLink>
      </>
    );
  } else {
    body = (
      <ul className={styles.list}>
        {list.data.map((saved) => (
          <li key={saved.report.code}>
            <SavedItem saved={saved} onRemove={() => void remove(saved.report.code)} />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <Shell current="saved">
      <Block className={styles.header}>
        <Question title={t('title')}>{session === null ? t('signIn') : t('why')}</Question>
      </Block>
      <div className={styles.body}>
        <p role="alert" className={styles.error}>
          {problem}
        </p>
        {body}
      </div>
    </Shell>
  );
}

function SavedItem({ saved, onRemove }: { saved: SavedReportDto; onRemove: () => void }) {
  const t = useTranslations('saved');
  const routes = useRoutes();
  const text = useAnimalText();
  const when = useWhen();
  const { report } = saved;
  const name = report.name ?? report.code;

  const remove = (
    <button type="button" className={styles.remove} onClick={onRemove}>
      <Trash weight="bold" aria-hidden="true" />
      {t('remove', { name })}
    </button>
  );

  if ('outcome' in saved) {
    return (
      <>
        <Link href={routes.report(report.code)} className={styles.ended}>
          <BookmarkSimple weight="fill" aria-hidden="true" />
          <span>
            <span className={styles.name}>{name}</span>
            <span className={styles.outcome}>{t(`outcome.${saved.outcome}`)}</span>
          </span>
        </Link>
        {remove}
      </>
    );
  }

  const open = saved.report;
  const [photo] = open.photos;
  return (
    <>
      <ReportCard
        status="lost"
        sex={open.sex}
        name={text.titleOf(open)}
        description={text.summary(open)}
        place={open.areaLabel ?? ''}
        time={when.short(open.lostAt, open.location)}
        photo={photo ? photoSource(photo, 'thumb') : undefined}
        species={open.species}
        href={routes.report(open.code)}
      />
      {remove}
    </>
  );
}

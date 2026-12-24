'use client';

// Everything that waits, in the order the API gives it: what puts a contact at
// stake first, then what is in public view.
import { CATALOG_TEXTS } from '@huellas/shared';
import type { CaseKind, CaseSummary, Locale } from '@huellas/shared';
import { CaretRight, Eye, Hourglass, Phone } from '@phosphor-icons/react/dist/ssr';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { cases } from '../../api/admin';
import { Button } from '../../ui/Button';
import { LoadingList } from '../../ui/States';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';
import styles from './Admin.module.css';
import { Failure } from './Failure';
import { dateTime } from './when';

export const URGENCY_ICONS = { CONTACT: Phone, LIVE: Eye, OTHER: Hourglass } as const;

interface Props {
  done?: string;
  caseAt: (next: { kind: CaseKind; id: string }) => string;
  verifications: string;
}

export function Queue({ done, caseAt, verifications }: Props) {
  const t = useTranslations('admin');
  const errorText = useErrorText();
  const load = useCallback((signal: AbortSignal) => cases(undefined, signal), []);
  const { data, error, reload, set } = useLoad(load);
  const [more, setMore] = useState(false);
  const [problem, setProblem] = useState<string>();

  const next = async () => {
    setMore(true);
    setProblem(undefined);
    try {
      const page = await cases(data!.meta!.nextCursor!);
      set({ data: [...data!.data, ...page.data], meta: page.meta });
    } catch (failure) {
      setProblem(errorText(failure));
    } finally {
      setMore(false);
    }
  };

  return (
    <>
      <h1>{t('queue.title')}</h1>
      <p role="status" className={styles.done}>
        {done}
      </p>
      {error !== undefined && !data ? (
        <Failure error={error} onRetry={reload} />
      ) : !data ? (
        <LoadingList message={t('loading')} />
      ) : data.data.length === 0 ? (
        <p>{t('queue.empty')}</p>
      ) : (
        <>
          <ol className={styles.cases}>
            {data.data.map((each) => (
              <li key={`${each.kind}-${each.id}`}>
                <CaseRow
                  item={each}
                  href={each.kind === 'VERIFICATION' ? verifications : caseAt(each)}
                />
              </li>
            ))}
          </ol>
          {data.meta?.hasMore && (
            <Button variant="secondary" loading={more} onClick={() => void next()}>
              {t('more')}
            </Button>
          )}
          <p role="alert" className={styles.problem}>
            {problem}
          </p>
        </>
      )}
    </>
  );
}

export function useReasonText() {
  const locale = useLocale() as Locale;
  return (reason: string): string =>
    (CATALOG_TEXTS[locale].complaintReasons as Record<string, string>)[reason] ?? reason;
}

function CaseRow({ item, href }: { item: CaseSummary; href: string }) {
  const t = useTranslations('admin');
  const reason = useReasonText();
  const Icon = URGENCY_ICONS[item.urgency];

  return (
    <Link href={href} className={styles.case}>
      <span>
        <span className={styles.urgency} data-urgency={item.urgency}>
          <Icon weight="bold" aria-hidden="true" />
          {t(`urgency.${item.urgency}`)}
        </span>
        <span className={styles.kind}>{t(`kind.${item.kind}`)}</span>
        {item.complaints > 0 && (
          <span>
            {t('queue.complaints', { count: item.complaints })}:{' '}
            {item.reasons.map(reason).join(', ')}
          </span>
        )}
        <span className={styles.muted}>
          {[
            t('queue.since', { date: dateTime(item.since) }),
            item.claimed && t('queue.claimed'),
            item.dismissedBefore > 0 && t('queue.before', { count: item.dismissedBefore }),
          ]
            .filter(Boolean)
            .join('. ')}
        </span>
      </span>
      <CaretRight weight="bold" aria-hidden="true" />
    </Link>
  );
}

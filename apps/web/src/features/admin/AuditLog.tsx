'use client';

// What the administration has done and read, newest first. Nothing here can be
// changed; a case that was decided opens from its line, to put it back.
import { CASE_KINDS } from '@huellas/shared';
import type { CaseKind } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { auditLog } from '../../api/admin';
import type { AuditEntry } from '../../api/admin';
import { Button } from '../../ui/Button';
import { LoadingList } from '../../ui/States';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';
import styles from './Admin.module.css';
import { Failure } from './Failure';
import { dateTime, shortId } from './when';

type CaseAt = (next: { kind: CaseKind; id: string }) => string;

export function AuditLog({ caseAt }: { caseAt: CaseAt }) {
  const t = useTranslations('admin');
  const errorText = useErrorText();
  const load = useCallback((signal: AbortSignal) => auditLog(undefined, signal), []);
  const { data, error, reload, set } = useLoad(load);
  const [more, setMore] = useState(false);
  const [problem, setProblem] = useState<string>();

  const next = async () => {
    setMore(true);
    setProblem(undefined);
    try {
      const page = await auditLog(data!.meta!.nextCursor!);
      set({ data: [...data!.data, ...page.data], meta: page.meta });
    } catch (failure) {
      setProblem(errorText(failure));
    } finally {
      setMore(false);
    }
  };

  return (
    <>
      <h1>{t('log.title')}</h1>
      {error !== undefined && !data ? (
        <Failure error={error} onRetry={reload} />
      ) : !data ? (
        <LoadingList message={t('loading')} />
      ) : (
        <>
          <ul className={styles.list}>
            {data.data.map((entry) => (
              <li key={entry.id}>
                <Entry entry={entry} caseAt={caseAt} />
              </li>
            ))}
          </ul>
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

function Entry({ entry, caseAt }: { entry: AuditEntry; caseAt: CaseAt }) {
  const t = useTranslations('admin');
  const kind = CASE_KINDS.find((each) => each === entry.targetType);
  // An action added later shows its own name until it has words here.
  const key = `log.actions.${entry.action as 'CASE_REMOVE'}` as const;
  const action = t.has(key) ? t(key) : entry.action;
  const about = kind ? t(`kind.${kind}`) : undefined;

  return (
    <>
      <strong>{action}</strong>
      {entry.reason && <span>{entry.reason}</span>}
      <span className={styles.muted}>
        {[dateTime(entry.createdAt), about, entry.targetId && shortId(entry.targetId)]
          .filter(Boolean)
          .join('. ')}
      </span>
      {kind && kind !== 'VERIFICATION' && entry.targetId && (
        <Link href={caseAt({ kind, id: entry.targetId })} className={styles.link}>
          {t('log.open')}
        </Link>
      )}
    </>
  );
}

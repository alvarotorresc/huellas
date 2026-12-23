'use client';

// Loading, nothing there, failure and no connection.
import { ArrowCounterClockwise, WifiSlash } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Button } from './Button';
import { PackCharacter } from './pack/PackCharacter';
import { ReportCardSkeleton } from './ReportCard';
import styles from './States.module.css';

export function LoadingList({ message, count = 3 }: { message: string; count?: number }) {
  return (
    <div>
      <p className={styles.loading} role="status">
        {message}
      </p>
      {Array.from({ length: count }, (_, index) => (
        <ReportCardSkeleton key={index} />
      ))}
    </div>
  );
}

interface EmptyProps {
  title: string;
  body: string;
  action?: ReactNode;
  /**
   * Siesta sleeps under it. Only where nothing is the matter: not for a search
   * of somebody's lost animal that found nothing.
   */
  companion?: boolean;
}

export function EmptyState({ title, body, action, companion = false }: EmptyProps) {
  return (
    <section className={styles.empty} data-surface="block">
      <div className={styles.text}>
        <h2 className={styles.big}>{title}</h2>
        <p>{body}</p>
      </div>
      {companion && (
        <div className={styles.companion}>
          <PackCharacter character="loafcat" />
        </div>
      )}
      {action && <div className={styles.action}>{action}</div>}
    </section>
  );
}

interface ErrorProps {
  title: string;
  /** What happened and what was kept. */
  body: string;
  retryLabel: string;
  onRetry: () => void;
  retrying?: boolean;
  retryingLabel?: string;
  /** What was being sent, and the other way out. */
  children?: ReactNode;
}

/** A failure. No mascot, no shaking, no sound. */
export function ErrorState({
  title,
  body,
  retryLabel,
  onRetry,
  retrying,
  retryingLabel,
  children,
}: ErrorProps) {
  return (
    <section className={styles.failure}>
      <div role="alert">
        <h2 className={styles.title}>{title}</h2>
        <p>{body}</p>
      </div>
      {children}
      <Button
        onClick={onRetry}
        loading={retrying}
        loadingLabel={retryingLabel}
        icon={<ArrowCounterClockwise weight="bold" aria-hidden="true" />}
      >
        {retryLabel}
      </Button>
    </section>
  );
}

export function OfflineBanner({ draft = false }: { draft?: boolean }) {
  const t = useTranslations('states');

  return (
    <p className={styles.offline} role="status">
      <WifiSlash weight="bold" aria-hidden="true" />
      {t(draft ? 'offline' : 'offlinePlain')}
    </p>
  );
}

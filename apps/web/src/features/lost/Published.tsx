'use client';

// It is out. What to do now: send it to the neighbours and put it up in the street.
import { Link as LinkIcon, Printer, WhatsappLogo } from '@phosphor-icons/react/dist/ssr';
import type { OwnerLostReport } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { report as readReport } from '../../api/owner';
import { Block, Question, TopBar } from '../../ui/Block';
import { Button } from '../../ui/Button';
import { PackCharacter } from '../../ui/pack/PackCharacter';
import { ErrorState, LoadingList } from '../../ui/States';
import { PushPrompt } from '../notifications/PushPrompt';
import { whatsappUrl } from '../report/share';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';
import { useRouter } from 'next/navigation';
import styles from './Lost.module.css';
import { useLossMessage } from './share';

export function Published({ id, report }: { id: string; report?: OwnerLostReport }) {
  const t = useTranslations('loss');
  const routes = useRoutes();
  const router = useRouter();
  const errorText = useErrorText();
  const load = useCallback((signal: AbortSignal) => readReport(id, signal), [id]);
  const read = useLoad(report ? null : load);
  const shown = report ?? read.data;

  if (!shown?.code) {
    return read.error ? (
      <ErrorState
        title={t('failTitle')}
        body={errorText(read.error)}
        retryLabel={t('retry')}
        onRetry={read.reload}
      />
    ) : (
      <LoadingList message={t('opening')} count={1} />
    );
  }

  const name = shown.name ?? t('yourAnimal');
  return (
    <>
      <Block className={styles.done}>
        <TopBar onClose={() => router.push(routes.home)} />
        <Question title={t('publishedTitle')}>{t('publishedBody', { name })}</Question>
        <div className={styles.mascot}>
          <PackCharacter character="mongrel" mood="happy" look={[-0.6, 0.4]} peek />
        </div>
      </Block>
      <Spread report={shown} />
      <div className={styles.body}>
        <PushPrompt reason="report" />
      </div>
      <div className={styles.bottom}>
        <Link className={styles.secondary} href={`${routes.mine}?report=${shown.id}`}>
          {t('seeSightings', { name })}
        </Link>
      </div>
    </>
  );
}

/** The message, ready to send, and the poster. */
export function Spread({ report }: { report: OwnerLostReport }) {
  const t = useTranslations('loss');
  const routes = useRoutes();
  const message = useLossMessage()(report);
  const [copied, setCopied] = useState('');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${message.text} ${message.url}`);
      setCopied(t('copied'));
    } catch {
      setCopied(t('copyFailed'));
    }
  };

  return (
    <div className={styles.body}>
      <h2>{t('spread')}</h2>
      <p className={styles.message}>
        {message.text} <span className={styles.url}>{message.url.replace(/^https?:\/\//, '')}</span>
      </p>
      <a
        className={styles.action}
        href={whatsappUrl(message)}
        target="_blank"
        rel="noreferrer noopener"
      >
        <WhatsappLogo weight="fill" aria-hidden="true" />
        {t('whatsapp')}
      </a>
      <Button
        variant="secondary"
        icon={<LinkIcon weight="bold" aria-hidden="true" />}
        onClick={() => void copy()}
      >
        {t('copy')}
      </Button>
      <p role="status" className={styles.hint}>
        {copied}
      </p>
      <h2>{t('street')}</h2>
      <Link className={styles.poster} href={routes.poster(report.code!)}>
        <Printer weight="bold" aria-hidden="true" />
        <span>
          <span className={styles.petName}>{t('poster')}</span>
          <span className={styles.petNote}>{t('posterDetail')}</span>
        </span>
      </Link>
    </div>
  );
}

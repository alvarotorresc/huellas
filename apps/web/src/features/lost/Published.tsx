'use client';

// It is out. What to do now: send it to the neighbours, put it up in the street and
// go out to look.
import { Copy, Printer, WhatsappLogo } from '@phosphor-icons/react/dist/ssr';
import type { OwnerLostReport } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { report as readReport } from '../../api/owner';
import { Button, ButtonLink } from '../../ui/Button';
import { PackCharacter } from '../../ui/pack/PackCharacter';
import { ReportCard } from '../../ui/ReportCard';
import { ErrorState, LoadingList } from '../../ui/States';
import { useAnimalText, useWhen } from '../animal/describe';
import { photoSource } from '../animal/photo';
import { PushPrompt } from '../notifications/PushPrompt';
import { whatsappUrl } from '../report/share';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';
import styles from './Published.module.css';
import { useLossMessage } from './share';

export function Published({ id, report }: { id: string; report?: OwnerLostReport }) {
  const t = useTranslations('loss');
  const routes = useRoutes();
  const errorText = useErrorText();
  const text = useAnimalText();
  const when = useWhen();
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
  const [photo] = shown.photos;
  return (
    <div className={styles.published}>
      <div className={styles.words}>
        <div className={styles.mascot} aria-hidden="true">
          <PackCharacter character="mongrel" mood="attentive" look={[0.6, 0.4]} peek />
        </div>
        <h1>{t('publishedTitle', { name })}</h1>
        <p className={styles.lead}>{t('publishedBody')}</p>
        <Spread report={shown} />
        <PushPrompt reason="report" />
      </div>
      <aside className={styles.aside}>
        <ReportCard
          layout="tile"
          status="lost"
          sex={shown.sex}
          species={shown.species}
          name={shown.name ?? text.titleOf(shown)}
          description={text.summary(shown)}
          place={shown.areaLabel ?? ''}
          time={shown.lostAt ? when.short(shown.lostAt, shown.location) : ''}
          photo={photo && photoSource(photo)}
          href={routes.report(shown.code)}
          priority
        />
        <p className={styles.code}>
          {t('code')} <b translate="no">{shown.code}</b>
        </p>
        <p>
          <Link href={`${routes.mine}?report=${shown.id}`}>{t('seeSightings', { name })}</Link>
        </p>
      </aside>
    </div>
  );
}

/** The three things that bring more eyes, in the order that costs least. */
export function Spread({ report }: { report: OwnerLostReport }) {
  const t = useTranslations('loss');
  const routes = useRoutes();
  const message = useLossMessage()(report);
  const [copied, setCopied] = useState('');
  const kind = { species: report.species, sex: report.sex === 'FEMALE' ? 'female' : 'other' };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${message.text} ${message.url}`);
      setCopied(t('copied'));
    } catch {
      setCopied(t('copyFailed'));
    }
  };

  return (
    <section className={styles.next} aria-labelledby="now">
      <h2 id="now">{t('now')}</h2>
      <ol>
        <li>
          <h3>{t('spread')}</h3>
          <p className={styles.message}>
            {message.text}{' '}
            <span className={styles.url}>{message.url.replace(/^https?:\/\//, '')}</span>
          </p>
          <div className={styles.buttons}>
            <ButtonLink
              inline
              icon={<WhatsappLogo weight="fill" aria-hidden="true" />}
              href={whatsappUrl(message)}
              target="_blank"
              rel="noreferrer noopener"
            >
              {t('whatsapp')}
            </ButtonLink>
            <Button
              variant="secondary"
              inline
              icon={<Copy weight="bold" aria-hidden="true" />}
              onClick={() => void copy()}
            >
              {t('copy')}
            </Button>
          </div>
          <p role="status" className={styles.copied}>
            {copied}
          </p>
        </li>
        <li>
          <h3>{t('street')}</h3>
          <p>{t('posterDetail')}</p>
          <div className={styles.buttons}>
            <ButtonLink
              variant="secondary"
              inline
              icon={<Printer weight="bold" aria-hidden="true" />}
              href={routes.poster(report.code!)}
            >
              {t('poster')}
            </ButtonLink>
          </div>
        </li>
        <li>
          <h3>{t('search', kind)}</h3>
          <p>
            {t('searchBody', kind)}{' '}
            <Link href={routes.guide('first-hour')}>{t('searchMore', kind)}</Link>
          </p>
        </li>
      </ol>
    </section>
  );
}

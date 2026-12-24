// The public page of a report, as it opens from a message. The same view serves
// the server rendering of the web and the client of the packaged app.
import { appConfig, PUBLIC_PAGE_TEXTS } from '@huellas/shared';
import type { Locale, OpenPublicLostReport, PublicLostReport } from '@huellas/shared';
import { Eye, Printer, ShieldCheck } from '@phosphor-icons/react/dist/ssr';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Wordmark } from '../../ui/brand/Wordmark';
import { ThemeButton } from '../../ui/ThemeButton';
import { Homecoming } from '../../ui/pack/Homecoming';
import { Photo } from '../../ui/Photo';
import { StatusTag } from '../../ui/StatusTag';
import { Complain } from '../complaints/Complain';
import { SaveButton } from '../saved/SaveButton';
import { useAnimalText, useWhen } from '../animal/describe';
import { photoSource } from '../animal/photo';
import { useRoutes } from '../shell/routes';
import { Sources } from '../shell/Sources';
import { PhoneReveal } from './PhoneReveal';
import styles from './Report.module.css';
import { useShareMessage } from './share';
import { ShareActions, ShareButton, WhatsappLink } from './ShareActions';
import { ZoneMap } from './ZoneMap';

export function ReportFrame({ children }: { children: ReactNode }) {
  const t = useTranslations('shell');
  const routes = useRoutes();

  return (
    <div className={styles.frame}>
      <header className={styles.header}>
        <Link
          href={routes.home}
          className={styles.brand}
          aria-label={t('homeLink', { brand: appConfig.displayName })}
        >
          <Wordmark />
        </Link>
        <ThemeButton />
      </header>
      <main className={styles.main}>{children}</main>
    </div>
  );
}

export function ReportView({ report }: { report: PublicLostReport }) {
  if (report.state === 'OPEN') return <OpenReport report={report} />;
  if (report.state === 'CLOSED_FOUND' && report.name) {
    return <FoundReport report={report} name={report.name} />;
  }
  return <ClosedNotice found={report.state === 'CLOSED_FOUND'} />;
}

function ClosedNotice({ found }: { found: boolean }) {
  const { title, body } = usePublicText(found ? 'closedFound' : 'closedOther');
  return <Neutral title={title} body={body} />;
}

function usePublicText(key: 'closedFound' | 'closedOther' | 'notAvailable') {
  return PUBLIC_PAGE_TEXTS[useLocale() as Locale][key];
}

/** The animal is home: the one page with something to celebrate. */
function FoundReport({ report, name }: { report: PublicLostReport; name: string }) {
  const t = useTranslations('report');
  const routes = useRoutes();
  const body = usePublicText('closedFound').body;
  const message = useShareMessage()(report);

  return (
    <ReportFrame>
      <div className={styles.homecoming}>
        <Homecoming name={name}>
          {body} {t('closedThanks')}
        </Homecoming>
        <div className={styles.after}>
          <ShareActions {...message} />
          <Link href={routes.explore} className={styles.textLink}>
            {t('back')}
          </Link>
        </div>
      </div>
    </ReportFrame>
  );
}

/** Words and a way on. No drawing, no colour of celebration, nothing that moves. */
export function Neutral({ title, body }: { title: string; body: string }) {
  const t = useTranslations('report');
  const routes = useRoutes();

  return (
    <ReportFrame>
      <div className={styles.neutral}>
        <h1>{title}</h1>
        <p>{body}</p>
        <Link href={routes.explore} className={styles.textLink}>
          {t('back')}
        </Link>
      </div>
    </ReportFrame>
  );
}

export function NotAvailable() {
  const { title, body } = usePublicText('notAvailable');
  return <Neutral title={title} body={body} />;
}

function OpenReport({ report }: { report: OpenPublicLostReport }) {
  const t = useTranslations('report');
  const routes = useRoutes();
  const animal = useAnimalText();
  const when = useWhen();
  const message = useShareMessage()(report);
  const name = report.name ?? animal.titleOf(report);
  const [main, ...others] = report.photos;
  const moment = when.full(report.lostAt, report.location);

  return (
    <ReportFrame>
      <article className={styles.report}>
        {/* On a phone the two columns melt into one, in the order of `order`. */}
        <div className={styles.column}>
          <div className={styles.pictures}>
            {main && (
              <Photo
                {...photoSource(main, 'full')}
                alt={t('photoAlt', { name })}
                className={styles.hero}
                priority
              />
            )}
            {others.length > 0 && (
              <ul className={styles.others} aria-label={t('photos', { name })}>
                {others.map((photo) => (
                  <li key={photo.id}>
                    <Photo {...photoSource(photo)} alt={t('photoAlt', { name })} />
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className={styles.place}>
            <ZoneMap zone={report.location} label={t('mapLabel')} />
            <p className={styles.zone}>
              <ShieldCheck weight="bold" aria-hidden="true" />
              {report.areaLabel ? t('zoneArea', { area: report.areaLabel }) : t('zone')}
            </p>
          </div>
        </div>

        <div className={styles.column}>
          <div className={styles.story}>
            <StatusTag status="lost" sex={report.sex} />
            <h1>
              {report.name
                ? t('lostTitle', { name: report.name })
                : t('lostTitleUnnamed', { species: report.species })}
            </h1>
            <p>{[`${animal.summary(report)}.`, ...animal.details(report)].join(' ')}</p>
            {report.marksNote && <p>{report.marksNote}</p>}
            <p className={styles.when}>
              {report.areaLabel
                ? t('lostLine', { ...moment, area: report.areaLabel })
                : t('lostLineNoArea', { ...moment })}
            </p>
            {report.chipLast4 && (
              <p className={styles.quiet}>{t('chip', { digits: report.chipLast4 })}</p>
            )}
          </div>

          <div className={styles.actions}>
            <Link href={routes.seenReport(report.code)} className={styles.primary}>
              <Eye weight="bold" aria-hidden="true" />
              {t('seen')}
            </Link>
            <div className={styles.pair}>
              <ShareButton {...message} />
              <SaveButton code={report.code} />
            </div>
            {report.hasPhone && <PhoneReveal code={report.code} />}
            <p className={styles.quietCentre}>{t('noAccount')}</p>
          </div>

          <div className={styles.spread}>
            <WhatsappLink {...message} />
            <Link href={routes.poster(report.code)} className={styles.textLink}>
              <Printer weight="bold" aria-hidden="true" />
              {t('poster')}
            </Link>
            <p className={styles.quiet}>{t('code', { code: report.code })}</p>
            <Complain target={{ reportCode: report.code }} />
          </div>
        </div>
      </article>
      <Sources />
    </ReportFrame>
  );
}

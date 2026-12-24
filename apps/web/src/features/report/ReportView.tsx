// The public page of a report, as it opens from a message. The same view serves
// the server rendering of the web and the client of the packaged app.
import { PUBLIC_PAGE_TEXTS } from '@huellas/shared';
import type { Locale, OpenPublicLostReport, PublicLostReport } from '@huellas/shared';
import { Eye, HandHeart, Printer } from '@phosphor-icons/react/dist/ssr';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { Breadcrumbs } from '../../ui/Breadcrumbs';
import { ButtonLink } from '../../ui/Button';
import { MoneyNotice } from '../../ui/Notice';
import { NumberedSteps } from '../../ui/NumberedSteps';
import { Homecoming } from '../../ui/pack/Homecoming';
import { StatusTag } from '../../ui/StatusTag';
import { Complain } from '../complaints/Complain';
import { SaveButton } from '../saved/SaveButton';
import { useAnimalText, useWhen } from '../animal/describe';
import { Traits } from '../animal/Traits';
import { useRoutes } from '../shell/routes';
import { Shell } from '../shell/Shell';
import { Gallery } from './Gallery';
import { NearbyReports } from './NearbyReports';
import { PhoneReveal } from './PhoneReveal';
import styles from './Report.module.css';
import { useShareMessage } from './share';
import { ShareButton, WhatsappLink } from './ShareActions';
import { ZoneMap } from './ZoneMap';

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
    <Shell>
      <div className={styles.homecoming}>
        <Homecoming
          name={name}
          actions={
            <>
              <ButtonLink inline href={routes.explore}>
                {t('back')}
              </ButtonLink>
              <WhatsappLink {...message} />
              <ShareButton {...message} />
            </>
          }
        >
          {body} {t('closedThanks')}
        </Homecoming>
      </div>
    </Shell>
  );
}

/** Words and a way on. No drawing, no colour of celebration, nothing that moves. */
export function Neutral({ title, body }: { title: string; body: string }) {
  const t = useTranslations('report');
  const routes = useRoutes();

  return (
    <Shell>
      <div className={styles.neutral} data-grave>
        <h1>{title}</h1>
        <p>{body}</p>
        <Link href={routes.explore} className={styles.textLink}>
          {t('back')}
        </Link>
      </div>
    </Shell>
  );
}

export function NotAvailable() {
  const { title, body } = usePublicText('notAvailable');
  return <Neutral title={title} body={body} />;
}

function OpenReport({ report }: { report: OpenPublicLostReport }) {
  const t = useTranslations('report');
  const labels = useTranslations('animal.trait');
  const routes = useRoutes();
  const animal = useAnimalText();
  const when = useWhen();
  const message = useShareMessage()(report);
  const name = report.name ?? animal.titleOf(report);
  const moment = when.full(report.lostAt, report.location);
  const sex = animal.sexOf(report.sex);
  const traits = [
    ...animal.traits(report).map(({ key, value }) => ({ label: labels(key), value })),
    ...(report.chipLast4
      ? [{ label: labels('chip'), value: t('chipValue', { digits: report.chipLast4 }) }]
      : []),
  ];

  return (
    <Shell>
      <article className={styles.report}>
        <Breadcrumbs path={[{ label: t('toMap'), href: routes.explore }]} />
        <div className={styles.columns}>
          <Gallery photos={report.photos} name={name} />

          <div className={styles.story}>
            <StatusTag status="lost" sex={report.sex} />
            <h1>
              {report.name
                ? t('lostTitle', { name: report.name })
                : t('lostTitleUnnamed', { species: report.species })}
            </h1>
            <p className={styles.lead}>
              {report.areaLabel
                ? t('lostLine', { ...moment, area: report.areaLabel })
                : t('lostLineNoArea', { ...moment })}
            </p>
            <div className={styles.actions}>
              <ButtonLink
                inline
                icon={<Eye weight="bold" aria-hidden="true" />}
                href={routes.seenReport(report.code)}
              >
                {t('seen')}
              </ButtonLink>
              <ButtonLink
                inline
                variant="secondary"
                icon={<HandHeart weight="bold" aria-hidden="true" />}
                href={routes.foundReport(report.code)}
              >
                {t('holding', { sex })}
              </ButtonLink>
              {report.hasPhone && <PhoneReveal code={report.code} />}
            </div>
            <p className={styles.quiet}>{t('noAccount')}</p>

            {(traits.length > 0 || report.marksNote) && (
              <section className={styles.recognise}>
                <h2>{t('recognise', { sex })}</h2>
                <Traits rows={traits} />
                {report.marksNote && <p>{report.marksNote}</p>}
              </section>
            )}
            <MoneyNotice>
              <p>
                <Link href={routes.guide('scams')}>{t('scams')}</Link>
              </p>
            </MoneyNotice>
          </div>
        </div>

        <div className={styles.columns}>
          <section className={styles.part}>
            <h2>{t('whereTitle')}</h2>
            <p className={styles.muted}>{t('zone')}</p>
            <ZoneMap zone={report.location} label={t('mapLabel')} />
          </section>

          <section className={styles.part}>
            <h2>
              {report.name ? t('ifSeenTitle', { name: report.name }) : t('ifSeenUnnamed', { sex })}
            </h2>
            <NumberedSteps
              steps={[
                { title: t('ifSeen.calm'), body: t('ifSeen.calmBody') },
                { title: t('ifSeen.photo'), body: t('ifSeen.photoBody', { sex }) },
                { title: t('ifSeen.tell'), body: t('ifSeen.tellBody') },
              ]}
            />
            <h3>{t('passOn')}</h3>
            <div className={styles.passOn}>
              <WhatsappLink small {...message} />
              <ShareButton small {...message} />
              <ButtonLink
                inline
                small
                variant="secondary"
                icon={<Printer weight="bold" aria-hidden="true" />}
                href={routes.poster(report.code)}
              >
                {t('poster')}
              </ButtonLink>
              <SaveButton small code={report.code} />
            </div>
            <p className={styles.quiet}>{t('code', { code: report.code })}</p>
            <Complain target={{ reportCode: report.code }} />
          </section>
        </div>

        <NearbyReports code={report.code} zone={report.location} />
      </article>
    </Shell>
  );
}

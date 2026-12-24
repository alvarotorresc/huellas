// The A4 poster: the word, the photo, the name, what to look for, where and when,
// and the way to the page. No phone number: anybody can print it. It is white, so that
// it costs little ink and reads as well from a black and white printer.
import { appConfig } from '@huellas/shared';
import type { OpenPublicLostReport, PublicLostReport } from '@huellas/shared';
import { Cat, Dog } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { ON_LIGHT } from '../../ui/brand/drawings';
import { Logo } from '../../ui/brand/Logo';
import { Breadcrumbs } from '../../ui/Breadcrumbs';
import { SharePosterSlot } from '../../native/slots';
import { useAnimalText, useWhen } from '../animal/describe';
import { photoSource } from '../animal/photo';
import { publicUrl, useRoutes } from '../shell/routes';
import { Shell } from '../shell/Shell';
import { focalPosition } from '../../ui/focal';
import styles from './Poster.module.css';
import { PrintButton } from './PrintButton';
import { qrModules } from './qr';

/** A long name is set smaller so that it stays on two lines at most. */
export const nameSize = (name: string): 'large' | 'medium' | 'small' =>
  name.length <= 8 ? 'large' : name.length <= 16 ? 'medium' : 'small';

/** Its longest word has to fit beside the marks. */
const longestWord = (name: string) => Math.max(...name.split(/\s+/).map((word) => word.length));

export function PosterView({ report, mono }: { report: PublicLostReport; mono: boolean }) {
  const t = useTranslations('poster');
  const routes = useRoutes();

  if (report.state !== 'OPEN') {
    return (
      <Shell>
        <div className={styles.closed}>
          <h1>{t('closedTitle')}</h1>
          <p>{t('closedBody')}</p>
          <Link href={routes.report(report.code)}>{t('back')}</Link>
        </div>
      </Shell>
    );
  }

  const base = routes.poster(report.code);
  const version = (bw: boolean) => (bw ? `${base}${base.includes('?') ? '&' : '?'}bn=1` : base);

  return (
    <Shell tabs={false}>
      <div className={styles.screen}>
        <div className={styles.controls}>
          <Breadcrumbs path={[{ label: t('back'), href: routes.report(report.code) }]} />
          <h1>{t('heading')}</h1>
          <p>{t('lead')}</p>
          <nav className={styles.versions} aria-label={t('version')}>
            <Link href={version(false)} replace aria-current={mono ? undefined : 'true'}>
              {t('color')}
            </Link>
            <Link href={version(true)} replace aria-current={mono ? 'true' : undefined}>
              {t('mono')}
            </Link>
          </nav>
          <PrintButton label={t('print')} />
          <SharePosterSlot />
          <p className={styles.hint}>{t('hint')}</p>
          <p>
            <Link href={routes.guide('posters')}>{t('how')}</Link>
          </p>
        </div>
        <Sheet report={report} mono={mono} />
      </div>
    </Shell>
  );
}

function Sheet({ report, mono }: { report: OpenPublicLostReport; mono: boolean }) {
  const t = useTranslations('poster');
  const animal = useAnimalText();
  const when = useWhen();
  const [photo] = report.photos;
  const source = photo && photoSource(photo, 'full');
  const name = report.name ?? animal.noun(report);
  const url = publicUrl(report.code);
  const shown = url.replace(/^https?:\/\//, '');
  const [host] = shown.split('/');
  const qr = qrModules(url);
  const word = t('lost', { sex: animal.sexOf(report.sex) });
  const moment = when.full(report.lostAt, report.location);
  // The words of the owner say the marks better than the tags, so they replace them.
  const described = report.marksNote ? { ...report, marks: [] } : report;
  const marks = [`${animal.summary(report)}.`, ...animal.details(described), report.marksNote]
    .filter(Boolean)
    .join(' ');
  const Silhouette = report.species === 'CAT' ? Cat : Dog;

  return (
    <article className={`${styles.sheet} ${mono ? styles.mono : ''}`} data-poster>
      <h2 className={styles.word}>
        <svg viewBox="0 0 714 140" role="img" aria-label={`${word}: ${name}`}>
          <text
            x="357"
            y="136"
            textAnchor="middle"
            textLength="714"
            lengthAdjust="spacingAndGlyphs"
          >
            {word}
          </text>
        </svg>
      </h2>
      <div className={styles.photo}>
        {source ? (
          // Printing needs the picture itself, at once and as large as it is.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={source.src}
            alt=""
            style={source.focal && { objectPosition: focalPosition(source.focal) }}
          />
        ) : (
          <Silhouette weight="fill" aria-hidden="true" />
        )}
      </div>
      <div className={styles.identity}>
        <p
          className={styles.name}
          data-size={nameSize(name)}
          style={{ '--longest-word': longestWord(name) } as CSSProperties}
        >
          {name}
        </p>
        <p className={styles.marks}>{marks}</p>
      </div>
      <p className={styles.since}>
        {report.areaLabel
          ? t('since', { ...moment, area: report.areaLabel })
          : t('sinceNoArea', { ...moment })}
      </p>
      <div className={styles.foot}>
        <div>
          <p className={styles.scan}>{t('scan', { sex: animal.sexOf(report.sex) })}</p>
          <p className={styles.type}>{t('type', { host: host! })}</p>
          <p className={styles.code}>{report.code}</p>
          <div className={styles.logo} role="img" aria-label={appConfig.displayName}>
            <Logo drawing={ON_LIGHT} ink={mono ? '#000000' : undefined} />
          </div>
        </div>
        <svg
          className={styles.qr}
          viewBox={`-2 -2 ${qr.size + 4} ${qr.size + 4}`}
          shapeRendering="crispEdges"
          role="img"
          aria-label={t('qr', { url: shown })}
        >
          <rect x="-2" y="-2" width={qr.size + 4} height={qr.size + 4} />
          <path d={qr.path} />
        </svg>
      </div>
    </article>
  );
}

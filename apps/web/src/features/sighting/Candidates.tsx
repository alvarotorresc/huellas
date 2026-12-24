'use client';

// "Is it any of these?": the sighting is already published, this only tells a
// family sooner.
import type { CreatedSighting } from '@huellas/shared';
import { Dog } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { linkSighting } from '../../api/sightings';
import { Button } from '../../ui/Button';
import { Photo } from '../../ui/Photo';
import { useAnimalText, useWhen } from '../animal/describe';
import { photoSource } from '../animal/photo';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import styles from './Candidates.module.css';
import { Problem } from './Problem';

/** More than this and the look-alikes drown the likely ones. */
const AT_FIRST = 3;

interface Props {
  created: CreatedSighting;
  onDone: (linked: boolean) => void;
}

export function Candidates({ created, onDone }: Props) {
  const t = useTranslations('sighting');
  const routes = useRoutes();
  const animal = useAnimalText();
  const when = useWhen();
  const errorText = useErrorText();
  const [picked, setPicked] = useState<string[]>([]);
  const [linking, setLinking] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const [all, setAll] = useState(false);
  const nextRef = useRef<HTMLHeadingElement>(null);
  // They come ordered, the most alike first.
  const shown = all ? created.candidates : created.candidates.slice(0, AT_FIRST);

  // The button that was pressed is gone: on to what it brought.
  useEffect(() => {
    if (all) nextRef.current?.focus();
  }, [all]);

  const pick = async (code: string) => {
    setLinking(code);
    setProblem(undefined);
    try {
      const codes = [...picked, code];
      await linkSighting(created.sighting.id, codes, created.sightingToken);
      setPicked(codes);
    } catch (error) {
      setProblem(errorText(error));
    } finally {
      setLinking(undefined);
    }
  };

  return (
    <div className={styles.candidates}>
      <div className={styles.head}>
        <h1>{t('candidates')}</h1>
        {created.notLinkedReason && <p>{t(`notLinked.${created.notLinkedReason}`)}</p>}
        <p>{t('candidatesLead')}</p>
      </div>
      <ul>
        {shown.map(({ report, score }, index) => {
          const name = report.name ?? animal.titleOf(report);
          const [photo] = report.photos;
          return (
            <li key={report.code}>
              <Link href={routes.report(report.code)} target="_blank" className={styles.face}>
                {photo ? (
                  <Photo {...photoSource(photo)} alt={name} className={styles.facePhoto} />
                ) : (
                  <span className={styles.facePhoto}>
                    <Dog weight="fill" aria-hidden="true" />
                  </span>
                )}
              </Link>
              <h2 ref={index === AT_FIRST ? nextRef : undefined} tabIndex={-1}>
                {name}
              </h2>
              <p>{animal.summary(report)}</p>
              <p className={styles.hint}>
                {[report.areaLabel, when.short(report.lostAt, report.location)]
                  .filter(Boolean)
                  .join('. ')}
              </p>
              {score !== null && <p className={styles.score}>{t('score', { score })}</p>}
              {picked.includes(report.code) ? (
                <p className={styles.picked} role="status">
                  {t('picked')}
                </p>
              ) : (
                <Button
                  loading={linking === report.code}
                  loadingLabel={t('picking')}
                  onClick={() => void pick(report.code)}
                >
                  <span className={styles.pickLabel}>{t('pick', { name })}</span>
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {shown.length < created.candidates.length && (
        <Button variant="text" inline onClick={() => setAll(true)}>
          {t('seeMore')}
        </Button>
      )}
      <Problem>{problem}</Problem>
      <div>
        <Button
          inline
          variant={picked.length ? 'primary' : 'secondary'}
          onClick={() => onDone(picked.length > 0)}
        >
          {t(picked.length ? 'finish' : 'none')}
        </Button>
      </div>
    </div>
  );
}

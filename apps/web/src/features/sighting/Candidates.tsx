'use client';

// "Is it any of these?": the sighting is already published, this only tells a
// family sooner.
import type { CreatedSighting } from '@huellas/shared';
import { Dog } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { linkSighting } from '../../api/sightings';
import { Button } from '../../ui/Button';
import { Photo } from '../../ui/Photo';
import { useAnimalText } from '../animal/describe';
import { photoSource } from '../animal/photo';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import styles from './Sighting.module.css';

interface Props {
  created: CreatedSighting;
  onDone: (linked: boolean) => void;
}

export function Candidates({ created, onDone }: Props) {
  const t = useTranslations('sighting');
  const routes = useRoutes();
  const animal = useAnimalText();
  const errorText = useErrorText();
  const [picked, setPicked] = useState<string[]>([]);
  const [linking, setLinking] = useState<string>();
  const [problem, setProblem] = useState<string>();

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
      <h1>{t('candidates')}</h1>
      {created.notLinkedReason && <p>{t(`notLinked.${created.notLinkedReason}`)}</p>}
      <p>{t('candidatesLead')}</p>
      <ul>
        {created.candidates.map(({ report, score }) => {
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
              <h2>{name}</h2>
              {score !== null && <p>{t('score', { score })}</p>}
              <p>{animal.summary(report)}</p>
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
      <p role="alert" className={styles.error}>
        {problem}
      </p>
      <div className={styles.bottom}>
        <Button
          variant={picked.length ? 'primary' : 'secondary'}
          onClick={() => onDone(picked.length > 0)}
        >
          {t(picked.length ? 'finish' : 'none')}
        </Button>
      </div>
    </div>
  );
}

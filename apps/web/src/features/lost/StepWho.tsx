'use client';

import { Cat, Dog, Plus } from '@phosphor-icons/react/dist/ssr';
import type { AnimalDto } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { Block, Question, TopBar } from '../../ui/Block';
import { Button } from '../../ui/Button';
import { Photo } from '../../ui/Photo';
import { ReportCardSkeleton } from '../../ui/ReportCard';
import { useAnimalText } from '../animal/describe';
import { photoSource } from '../animal/photo';
import { useRoutes } from '../shell/routes';
import styles from './Lost.module.css';

interface Props {
  list: { data?: AnimalDto[]; error?: unknown };
  onPick: (animal: AnimalDto) => void;
  onOther: () => void;
  onBack: () => void;
}

/** One tap on the face of who is missing. Another animal never has to wait. */
export function StepWho({ list, onPick, onOther, onBack }: Props) {
  const t = useTranslations('loss');
  const routes = useRoutes();
  const text = useAnimalText();

  return (
    <>
      <Block>
        <TopBar onBack={onBack} />
        <Question title={t('who')} />
      </Block>
      <div className={styles.body}>
        {!list.data && !list.error && <ReportCardSkeleton />}
        {list.error !== undefined && !list.data && <p role="status">{t('whoFailed')}</p>}
        <ul className={styles.pets}>
          {list.data?.map((animal) => {
            const [photo] = animal.photos;
            const Silhouette = animal.species === 'CAT' ? Cat : Dog;
            const open = animal.reports.find((report) => report.status === 'OPEN');
            const name = animal.name ?? text.noun(animal);
            const content = (
              <>
                {photo ? (
                  <Photo {...photoSource(photo, 'thumb')} alt="" className={styles.face} priority />
                ) : (
                  <span className={styles.face}>
                    <Silhouette weight="fill" aria-hidden="true" />
                  </span>
                )}
                <span>
                  <span className={styles.petName}>{name}</span>
                  <span className={styles.petNote}>
                    {open ? t('alreadyOpen') : text.summary(animal)}
                  </span>
                </span>
              </>
            );
            return (
              <li key={animal.id}>
                {open ? (
                  <Link href={`${routes.mine}?report=${open.id}`} className={styles.pet}>
                    {content}
                  </Link>
                ) : (
                  <button type="button" className={styles.pet} onClick={() => onPick(animal)}>
                    {content}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        <Button variant="secondary" icon={<Plus weight="bold" />} onClick={onOther}>
          {t('otherAnimal')}
        </Button>
      </div>
    </>
  );
}

'use client';

// A shelter close by and its animals, or what shelters are here for while there is none.
import type { ListedShelterAnimal, PublicShelterPage } from '@huellas/shared';
import { Cat, Dog, HouseLine, MapPin, PawPrint, SealCheck } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useCallback } from 'react';
import { shelterDirectory, shelterPage } from '../../api/directory';
import { useArea } from '../../geo/useArea';
import { ButtonLink } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { IconTile } from '../../ui/IconTile';
import { Photo } from '../../ui/Photo';
import { Section } from '../../ui/Section';
import { Skeleton } from '../../ui/Skeleton';
import { ErrorState } from '../../ui/States';
import { useAnimalText } from '../animal/describe';
import { headFirst } from '../animal/photo';
import { SPAIN_VIEW } from '../explore/bounds';
import { useAgeText } from '../shelters/age';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';
import styles from './SheltersSection.module.css';
import { useNear } from './useNear';

const SHOWN = 4;

export function SheltersSection() {
  const t = useTranslations('home');
  const routes = useRoutes();
  const errorText = useErrorText();
  const { ref, near } = useNear<HTMLDivElement>();
  const area = useArea();
  const { lat, lng } = area ?? SPAIN_VIEW.center;

  const load = useCallback(
    async (signal: AbortSignal): Promise<PublicShelterPage | null> => {
      const [nearest] = (await shelterDirectory({ lat, lng }, undefined, signal)).data;
      return nearest ? shelterPage(nearest.id, { signal }) : null;
    },
    [lat, lng],
  );
  const { data, error, reload } = useLoad(near && area !== undefined ? load : null);

  let body;
  if (data) {
    body = <Nearest page={data} />;
  } else if (data === null) {
    body = <None />;
  } else if (error !== undefined) {
    body = (
      <ErrorState
        title={t('sheltersFailed')}
        body={errorText(error)}
        retryLabel={t('sheltersRetry')}
        onRetry={reload}
      />
    );
  } else {
    body = (
      <>
        <p className="visually-hidden" role="status">
          {near && t('sheltersLoading')}
        </p>
        <Skeleton className={styles.waiting} />
      </>
    );
  }

  return (
    <Section surface="tint" labelledBy="shelters-title">
      <h2 id="shelters-title">{t('sheltersTitle')}</h2>
      <p className={styles.under}>{t('sheltersLead')}</p>
      <div ref={ref} className={styles.body}>
        {body}
      </div>
      <p className={styles.more}>
        <ButtonLink inline variant="secondary" href={routes.shelters}>
          {t('sheltersAll')}
        </ButtonLink>
      </p>
    </Section>
  );
}

function Nearest({ page: { shelter, animals, sightings } }: { page: PublicShelterPage }) {
  const t = useTranslations('home');
  const words = useTranslations('shelters');
  const routes = useRoutes();
  const picture =
    animals.find(({ photos }) => photos.length > 0)?.photos[0] ??
    sightings.find(({ photo }) => photo)?.photo;
  const shown = animals.slice(0, SHOWN);

  return (
    <div className={styles.nearest}>
      <Link href={routes.shelter(shelter.id)} className={styles.shelter}>
        {picture ? (
          <Photo {...headFirst(picture)} alt="" className={styles.picture} />
        ) : (
          <span className={`${styles.picture} ${styles.unpictured}`}>
            <HouseLine weight="fill" aria-hidden="true" />
          </span>
        )}
        <span className={styles.about}>
          <span className={styles.name}>{shelter.name}</span>
          <span className={styles.verified}>
            <SealCheck weight="fill" aria-hidden="true" />
            {words('verified', { kind: words(`kind.${shelter.kind}`) })}
          </span>
          {shelter.description && <span className={styles.words}>{shelter.description}</span>}
          <span className={styles.fact}>
            <MapPin weight="bold" aria-hidden="true" />
            {shelter.address}
          </span>
          <span className={styles.fact}>
            <PawPrint weight="bold" aria-hidden="true" />
            {t('shelterCounts', { adoption: animals.length, waiting: sightings.length })}
          </span>
        </span>
      </Link>
      {shown.length > 0 ? (
        <ul className={styles.adoptions}>
          {shown.map((animal) => (
            <li key={animal.code}>
              <Adoption animal={animal} />
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.words}>{t('shelterNoAnimals')}</p>
      )}
    </div>
  );
}

function Adoption({ animal }: { animal: ListedShelterAnimal }) {
  const routes = useRoutes();
  const text = useAnimalText();
  const age = useAgeText();
  const [photo] = animal.photos;
  const Silhouette = animal.species === 'CAT' ? Cat : Dog;

  return (
    <Link href={routes.adoption(animal.code)} className={styles.adoption}>
      {photo ? (
        <Photo {...headFirst(photo)} alt="" className={styles.face} />
      ) : (
        <span className={`${styles.face} ${styles.unpictured}`}>
          <Silhouette weight="fill" aria-hidden="true" />
        </span>
      )}
      <span className={styles.name}>{animal.name ?? text.noun(animal)}</span>
      <span className={styles.words}>
        {text.summary(animal)}
        {animal.approxAgeMonths !== null && `. ${age(animal.approxAgeMonths)}`}
      </span>
    </Link>
  );
}

/** Nobody is made up to fill the place: it says what will be there. */
function None() {
  const t = useTranslations('home.noShelters');
  const routes = useRoutes();

  return (
    <div className={styles.none}>
      <Card>
        <IconTile icon={PawPrint} />
        <h3>{t('adoptTitle')}</h3>
        <p>{t('adoptText')}</p>
      </Card>
      <Card>
        <IconTile icon={SealCheck} tone="blue" />
        <h3>{t('joinTitle')}</h3>
        <p>{t('joinText')}</p>
        <p>
          <Link href={routes.guide('shelters')}>{t('join')}</Link>
        </p>
      </Card>
    </div>
  );
}

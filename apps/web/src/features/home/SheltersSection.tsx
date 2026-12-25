'use client';

// A shelter close by and its animals, with those of others up to four, or what shelters
// are here for while there is none.
import type { AdoptionCard, ListedShelterAnimal, PhotoDto, PublicShelterPage } from '@levy/shared';
import { Cat, Dog, MapPin, PawPrint, SealCheck } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useCallback } from 'react';
import { adoptions, shelterDirectory, shelterPage } from '../../api/directory';
import { useArea } from '../../geo/useArea';
import { ButtonLink } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { IconTile } from '../../ui/IconTile';
import { PackCharacter } from '../../ui/pack/PackCharacter';
import { Photo } from '../../ui/Photo';
import { Section } from '../../ui/Section';
import { Skeleton } from '../../ui/Skeleton';
import { ErrorState } from '../../ui/States';
import { useAnimalText } from '../animal/describe';
import { headFirst } from '../animal/photo';
import { SPAIN_VIEW } from '../explore/bounds';
import { useAgeText } from '../shelters/age';
import { animalAnchor } from '../shelters/anchors';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';
import styles from './SheltersSection.module.css';
import { useNear } from './useNear';

const SHOWN = 4;

interface Close {
  page: PublicShelterPage;
  /** Animals of other shelters, asked for only when this one does not fill the place. */
  elsewhere: AdoptionCard[];
}

/** Those that can still be adopted. */
const offeredBy = ({ animals }: PublicShelterPage): ListedShelterAnimal[] =>
  animals.filter(({ status }) => status !== 'ADOPTED');

export function SheltersSection() {
  const t = useTranslations('home');
  const routes = useRoutes();
  const errorText = useErrorText();
  const { ref, near } = useNear<HTMLDivElement>();
  const area = useArea();
  const { lat, lng } = area ?? SPAIN_VIEW.center;

  const load = useCallback(
    async (signal: AbortSignal): Promise<Close | null> => {
      const cards = (await shelterDirectory({ lat, lng }, undefined, signal)).data;
      // Without a place of one's own none is close by: one with animals to show goes first.
      const nearest = (!area && cards.find(({ adoptionCount }) => adoptionCount > 0)) || cards[0];
      if (!nearest) return null;
      const page = await shelterPage(nearest.id, { signal });
      const places = SHOWN - offeredBy(page).length;
      if (places <= 0) return { page, elsewhere: [] };
      const others = await adoptions({}, signal).catch((error: unknown) => {
        // What this shelter offers is worth showing without them.
        if (places < SHOWN) return { data: [] };
        throw error;
      });
      const elsewhere = others.data.filter(({ shelter }) => shelter.id !== page.shelter.id);
      return { page, elsewhere: elsewhere.slice(0, places) };
    },
    [area, lat, lng],
  );
  const { data, error, reload } = useLoad(near && area !== undefined ? load : null);

  let body;
  if (data) {
    body = <Nearest {...data} />;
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

/** One that is not repeated next to it, if there is any, and never one that is hard to see. */
function pictureOf(page: PublicShelterPage, beside: (PhotoDto | undefined)[]) {
  const pictures = [
    ...offeredBy(page).flatMap(({ photos }) => photos),
    ...page.sightings.flatMap(({ photo }) => photo ?? []),
  ].filter(({ sensitive }) => !sensitive);
  return pictures.find(({ id }) => !beside.some((each) => each?.id === id)) ?? pictures.at(-1);
}

function Nearest({ page, elsewhere }: Close) {
  const t = useTranslations('home');
  const words = useTranslations('shelters');
  const routes = useRoutes();
  const { shelter, sightings } = page;
  const offered = offeredBy(page);
  const own = offered.slice(0, SHOWN);
  const picture = pictureOf(
    page,
    own.map(({ photos }) => photos[0]),
  );

  return (
    <div className={styles.nearest}>
      <Link href={routes.shelter(shelter.id)} className={styles.shelter}>
        {picture ? (
          <Photo {...headFirst(picture)} alt="" className={styles.picture} />
        ) : (
          <span className={`${styles.picture} ${styles.nophoto}`}>
            <PackCharacter character="mongrel" mood="attentive" look={[0.4, 0]} />
          </span>
        )}
        <span className={styles.about}>
          <span className={styles.name}>{shelter.name}</span>
          <span className={styles.verified}>
            <SealCheck weight="fill" aria-hidden="true" />
            {words('verified', { kind: shelter.kind })}
          </span>
          {shelter.description && <span className={styles.words}>{shelter.description}</span>}
          <span className={styles.fact}>
            <MapPin weight="bold" aria-hidden="true" />
            {shelter.address}
          </span>
          <span className={styles.fact}>
            <PawPrint weight="bold" aria-hidden="true" />
            {t('shelterCounts', { adoption: offered.length, waiting: sightings.length })}
          </span>
        </span>
      </Link>
      {own.length + elsewhere.length > 0 ? (
        <div className={styles.beside}>
          {own.length === 0 && <p>{t('shelterElsewhere')}</p>}
          <ul className={styles.adoptions} data-count={own.length + elsewhere.length}>
            {own.map((animal) => (
              <li key={animal.code}>
                <Adoption
                  animal={animal}
                  photo={animal.photos[0]}
                  by={elsewhere.length > 0 ? shelter.name : undefined}
                  href={routes.adoption(animal.code)}
                />
              </li>
            ))}
            {elsewhere.map((animal) => (
              <li key={animal.code}>
                <Adoption
                  animal={animal}
                  photo={animal.photo}
                  by={animal.shelter.name}
                  href={`${routes.shelter(animal.shelter.id)}#${animalAnchor(animal.code)}`}
                />
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className={styles.words}>{t('shelterNoAnimals')}</p>
      )}
    </div>
  );
}

interface AdoptionProps {
  animal: ListedShelterAnimal | AdoptionCard;
  photo: PhotoDto | null | undefined;
  /** Who offers it, unless they are all of the shelter next to it. */
  by?: string;
  href: string;
}

function Adoption({ animal, photo, by, href }: AdoptionProps) {
  const text = useAnimalText();
  const age = useAgeText();
  const Silhouette = animal.species === 'CAT' ? Cat : Dog;

  return (
    <Link href={href} className={styles.adoption}>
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
      {by && <span className={styles.words}>{by}</span>}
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

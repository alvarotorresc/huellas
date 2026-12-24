// An animal waiting for a home, with everything a person needs to decide whether
// to ask about it.
import type { ListedShelterAnimal, PublicShelterAnimal } from '@huellas/shared';
import { Cat, Dog } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { Photo } from '../../ui/Photo';
import { StatusTag } from '../../ui/StatusTag';
import { useAnimalText } from '../animal/describe';
import { Complain } from '../complaints/Complain';
import { headFirst } from '../animal/photo';
import { useAgeText } from './age';
import { InterestButton } from './InterestForm';
import styles from './Shelters.module.css';

interface Props {
  animal: PublicShelterAnimal | ListedShelterAnimal;
  /** Under a heading that already says they are in adoption. */
  listed?: boolean;
}

export function AdoptionCard({ animal, listed = false }: Props) {
  const t = useTranslations('adoption');
  const text = useAnimalText();
  const age = useAgeText();
  const name = animal.name ?? text.noun(animal);
  const [photo] = animal.photos;
  const Silhouette = animal.species === 'CAT' ? Cat : Dog;
  const adopted = animal.status === 'ADOPTED';
  const reserved = animal.status === 'ADOPTION_RESERVED';
  const facts = [
    animal.approxAgeMonths !== null && age(animal.approxAgeMonths),
    animal.neutered !== null &&
      t('neutered', { sex: text.sexOf(animal.sex), neutered: animal.neutered ? 'yes' : 'no' }),
  ].filter(Boolean);

  return (
    <article className={styles.animal} aria-label={name}>
      {photo ? (
        <Photo {...headFirst(photo)} alt={t('photoAlt', { name })} className={styles.picture} />
      ) : (
        <span className={`${styles.picture} ${styles.unpictured}`}>
          <Silhouette weight="fill" aria-hidden="true" />
        </span>
      )}
      <div className={styles.info}>
        {reserved && <p className={styles.reserved}>{t('reserved')}</p>}
        {adopted && <p className={styles.reserved}>{t('adopted')}</p>}
        {!adopted && !listed && <StatusTag status="adoption" />}
        <h3 tabIndex={-1}>{name}</h3>
        <p>
          {text.summary(animal)}
          {facts.length > 0 && `. ${facts.join('. ')}`}
        </p>
        {animal.temperament && <p>{animal.temperament}</p>}
        {animal.adoptionRequirements && (
          <p>
            <strong>{t('requirements')}</strong> {animal.adoptionRequirements}
          </p>
        )}
        {animal.chipLast4 && (
          <p className={styles.hint}>{t('chip', { digits: animal.chipLast4 })}</p>
        )}
        {!adopted && <InterestButton code={animal.code} name={name} reserved={reserved} />}
        <Complain target={{ adoptionCode: animal.code }} />
      </div>
    </article>
  );
}

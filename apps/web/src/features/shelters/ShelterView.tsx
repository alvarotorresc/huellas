// The public page of a shelter: how to reach it, the animals it has in adoption
// and those waiting for their family. Its place is public on purpose.
import type { PublicShelterPage, PublicSighting } from '@huellas/shared';
import {
  Clock,
  EnvelopeSimple,
  HandHeart,
  MapPin,
  Phone,
  SealCheck,
} from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { Photo } from '../../ui/Photo';
import { spokenPhone } from '../../ui/phone';
import { useAnimalText, useWhen } from '../animal/describe';
import { Complain } from '../complaints/Complain';
import { headFirst } from '../animal/photo';
import { ReportFrame } from '../report/ReportView';
import { useRoutes } from '../shell/routes';
import { AdoptionCard } from './AdoptionCard';
import styles from './Shelters.module.css';

export const mapsUrl = ({ lat, lng }: { lat: number; lng: number }): string =>
  `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`;

export function ShelterView({ page }: { page: PublicShelterPage }) {
  const t = useTranslations('shelters');
  const { shelter, animals, sightings } = page;

  return (
    <ReportFrame>
      <div className={styles.page}>
        <header className={styles.hero} data-surface="block">
          <p className={styles.verified}>
            <SealCheck weight="fill" aria-hidden="true" />
            {t('verified', { kind: t(`kind.${shelter.kind}`) })}
          </p>
          <h1>{shelter.name}</h1>
          {shelter.description && <p>{shelter.description}</p>}
        </header>

        <ul className={styles.contact}>
          <li>
            <MapPin weight="bold" aria-hidden="true" />
            <a href={mapsUrl(shelter.location)} rel="noreferrer noopener" target="_blank">
              {shelter.address}
            </a>
          </li>
          {shelter.openingHours && (
            <li>
              <Clock weight="bold" aria-hidden="true" />
              <span>{shelter.openingHours}</span>
            </li>
          )}
          {shelter.publicPhone && (
            <li>
              <Phone weight="bold" aria-hidden="true" />
              <a href={`tel:${shelter.publicPhone}`}>{spokenPhone(shelter.publicPhone)}</a>
            </li>
          )}
          <li>
            <EnvelopeSimple weight="bold" aria-hidden="true" />
            <a href={`mailto:${shelter.publicEmail}`}>{shelter.publicEmail}</a>
          </li>
        </ul>

        <section className={styles.section} aria-labelledby="adoption-title">
          <h2 id="adoption-title">{t('adoption')}</h2>
          {animals.length === 0 ? (
            <p>{t('noAdoption')}</p>
          ) : (
            <>
              <p className={styles.free}>
                <HandHeart weight="bold" aria-hidden="true" />
                {t('free')}
              </p>
              <ul className={styles.animals}>
                {animals.map((animal) => (
                  <li key={animal.code}>
                    <AdoptionCard animal={animal} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <section className={styles.section} aria-labelledby="waiting-title">
          <h2 id="waiting-title">{t('waiting')}</h2>
          {sightings.length === 0 ? (
            <p>{t('noWaiting')}</p>
          ) : (
            <ul className={styles.waiting}>
              {sightings.map((sighting) => (
                <li key={sighting.id}>
                  <Waiting sighting={sighting} />
                </li>
              ))}
            </ul>
          )}
        </section>
        <Complain target={{ shelterId: shelter.id }} />
      </div>
    </ReportFrame>
  );
}

function Waiting({ sighting }: { sighting: PublicSighting }) {
  const t = useTranslations('shelters');
  const routes = useRoutes();
  const text = useAnimalText();
  const when = useWhen();

  return (
    <Link href={routes.exploreSighting(sighting.id)} className={styles.waitingCard}>
      {sighting.photo && (
        <Photo {...headFirst(sighting.photo, 'thumb')} alt="" className={styles.thumb} />
      )}
      <span>
        <span className={styles.name}>{text.summary(sighting)}</span>
        <span className={styles.hint}>
          {t('foundAt', {
            place: sighting.areaLabel ?? 'none',
            when: when.inline(sighting.occurredAt, sighting.location),
          })}
        </span>
      </span>
    </Link>
  );
}

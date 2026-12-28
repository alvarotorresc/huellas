// The public page of a shelter: who they are, the animals it has in adoption, those
// waiting for their family and how to reach it. Its place is public on purpose.
import type { PublicShelterPage, PublicSighting } from '@levy/shared';
import {
  Clock,
  EnvelopeSimple,
  HandCoins,
  MapPin,
  Phone,
  SealCheck,
} from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { Breadcrumbs } from '../../ui/Breadcrumbs';
import { ButtonLink } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Notice } from '../../ui/Notice';
import { PackCharacter } from '../../ui/pack/PackCharacter';
import { spokenPhone } from '../../ui/phone';
import { Photo } from '../../ui/Photo';
import { ReportCard } from '../../ui/ReportCard';
import { useAnimalText, useWhen } from '../animal/describe';
import { headFirst } from '../animal/photo';
import { Complain } from '../complaints/Complain';
import { PlaceMap } from '../places/PlaceMap';
import { useRoutes } from '../shell/routes';
import { Shell } from '../shell/Shell';
import { AdoptionList } from './AdoptionList';
import { AnimalTarget } from './AnimalTarget';
import styles from './Shelters.module.css';

export const mapsUrl = ({ lat, lng }: { lat: number; lng: number }): string =>
  `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`;

export function ShelterView({ page }: { page: PublicShelterPage }) {
  return (
    <Shell current="shelters">
      <AnimalTarget />
      <ShelterSheet page={page} />
    </Shell>
  );
}

/** `preview` leaves out what only makes sense for a visitor. */
export function ShelterSheet({
  page,
  preview = false,
}: {
  page: PublicShelterPage;
  preview?: boolean;
}) {
  const t = useTranslations('shelters');
  const routes = useRoutes();
  const { shelter, animals, sightings } = page;
  const offered = animals.some((animal) => animal.status !== 'ADOPTED');
  const { needs } = shelter;

  return (
    <div className={styles.sheet}>
      <div className={styles.page}>
        {!preview && <Breadcrumbs path={[{ label: t('all'), href: routes.shelters }]} />}
        <header className={styles.hero} data-surface="warm">
          <div className={styles.intro}>
            <p className={styles.verified}>
              <SealCheck weight="fill" aria-hidden="true" />
              {t('verified', { kind: shelter.kind })}
            </p>
            <h1>{shelter.name}</h1>
            <p className={styles.hint}>
              <MapPin weight="bold" aria-hidden="true" />
              <span>{shelter.address}</span>
            </p>
            <div className={styles.row}>
              {offered && (
                <ButtonLink inline href="#adoption">
                  {t('seeAdoption')}
                </ButtonLink>
              )}
              <ButtonLink inline variant={offered ? 'secondary' : 'primary'} href="#help">
                {t('helpTitle')}
              </ButtonLink>
            </div>
          </div>
          <Faces page={page} />
        </header>

        <div className={styles.body}>
          <div className={styles.parts}>
            {shelter.description && (
              <section aria-labelledby="about-title">
                <h2 id="about-title">{t('about')}</h2>
                <p className={styles.about}>{shelter.description}</p>
              </section>
            )}

            <section id="adoption" aria-labelledby="adoption-title">
              {animals.length === 0 ? (
                <>
                  <h2 id="adoption-title">{t('adoption')}</h2>
                  <p>{t('noAdoption')}</p>
                </>
              ) : (
                <>
                  <AdoptionList animals={animals} title={t('adoption')} titleId="adoption-title" />
                  <Notice icon={HandCoins}>
                    <p>{t('costs')}</p>
                    <p>{t('free')}</p>
                  </Notice>
                </>
              )}
            </section>

            <section aria-labelledby="waiting-title">
              <h2 id="waiting-title">{t('waiting')}</h2>
              {sightings.length === 0 ? (
                <p>{t('noWaiting')}</p>
              ) : (
                <>
                  <p className={styles.muted}>{t('waitingLead')}</p>
                  <ul className={styles.waiting}>
                    {sightings.map((sighting) => (
                      <li key={sighting.id}>
                        <Waiting sighting={sighting} />
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>

            <section id="help" aria-labelledby="help-title">
              <h2 id="help-title">{needs.length > 0 ? t('needsTitle') : t('helpTitle')}</h2>
              {needs.length === 0 ? (
                <p>{t('help')}</p>
              ) : (
                <>
                  <ul className={styles.needs}>
                    {needs.map(({ title, detail }) => (
                      <li key={`${title} ${detail}`}>
                        <strong>{title}</strong>
                        <span>{detail}</span>
                      </li>
                    ))}
                  </ul>
                  <p>{t(shelter.publicPhone ? 'callFirst' : 'writeFirst')}</p>
                </>
              )}
            </section>
          </div>

          <aside className={styles.aside} id="contact" aria-labelledby="contact-title">
            <Card className={styles.contact}>
              <h2 id="contact-title">{t('contact')}</h2>
              <ul>
                <li>
                  <Clock weight="bold" aria-hidden="true" />
                  <span>{shelter.openingHours ?? t('noHours')}</span>
                </li>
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
                <li>
                  <MapPin weight="bold" aria-hidden="true" />
                  <a href={mapsUrl(shelter.location)} rel="noreferrer noopener" target="_blank">
                    {shelter.address}
                  </a>
                </li>
              </ul>
              <ButtonLink
                icon={<EnvelopeSimple weight="bold" aria-hidden="true" />}
                href={`mailto:${shelter.publicEmail}`}
              >
                {t('write')}
              </ButtonLink>
            </Card>
            <PlaceMap
              className={styles.place}
              label={t('placeLabel', { name: shelter.name })}
              center={shelter.location}
              zoom={14}
              items={[
                {
                  id: shelter.id,
                  name: shelter.name,
                  point: shelter.location,
                  status: 'shelter',
                },
              ]}
            />
            <p className={styles.small}>{t('publicAddress')}</p>
            {!preview && <Complain target={{ shelterId: shelter.id }} />}
          </aside>
        </div>
      </div>
    </div>
  );
}

const FACES = 3;

/** A few of its own animals. Without a photo to show, somebody of the pack. */
function Faces({ page: { shelter, animals, sightings } }: { page: PublicShelterPage }) {
  const t = useTranslations('shelters');
  const text = useAnimalText();
  const faces = [
    ...animals
      .filter((animal) => animal.status !== 'ADOPTED')
      .map((animal) => ({
        name: animal.name ?? text.noun(animal),
        photo: animal.photos.find((each) => !each.sensitive),
      })),
    ...sightings.map((sighting) => ({ name: text.summary(sighting), photo: sighting.photo })),
  ]
    .flatMap(({ name, photo }) => (photo && !photo.sensitive ? [{ name, photo }] : []))
    .slice(0, FACES);

  if (faces.length === 0) {
    return (
      <div className={styles.nobody} aria-hidden="true">
        <PackCharacter character="mongrel" look={[-0.6, 0.2]} />
      </div>
    );
  }
  return (
    <div className={styles.faces} data-count={faces.length}>
      {faces.map(({ name, photo }) => (
        <Photo
          key={photo.id}
          {...headFirst(photo, 'full')}
          alt={t('photoOf', { name, shelter: shelter.name })}
          priority
        />
      ))}
    </div>
  );
}

function Waiting({ sighting }: { sighting: PublicSighting }) {
  const routes = useRoutes();
  const text = useAnimalText();
  const when = useWhen();

  return (
    <ReportCard
      status="inCustody"
      sex={sighting.sex}
      name={text.titleOf({ species: sighting.species, sex: sighting.sex }, 'IN_CUSTODY')}
      description={text.summary(sighting)}
      place={sighting.areaLabel ?? ''}
      time={when.short(sighting.occurredAt, sighting.location)}
      photo={sighting.photo ? headFirst(sighting.photo, 'thumb') : undefined}
      species={sighting.species}
      href={routes.exploreSighting(sighting.id)}
    />
  );
}

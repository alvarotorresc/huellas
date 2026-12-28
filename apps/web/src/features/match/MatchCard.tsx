'use client';

// One sighting beside the animal that was lost: the two photos, why it was put
// here, what was said, and the three answers. Nothing here celebrates.
import { CONTACT_REQUEST_TEXTS, FILTERS, MATCHING_TEXTS } from '@levy/shared';
import type { OwnerLostReport, OwnerMatch } from '@levy/shared';
import { useLocale, useTranslations } from 'next-intl';
import { DecisionButtons } from '../../ui/DecisionButtons';
import type { Decision } from '../../ui/DecisionButtons';
import { MatchExplanation } from '../../ui/MatchExplanation';
import { Photo } from '../../ui/Photo';
import { PhotoCompare } from '../../ui/PhotoCompare';
import { useAnimalText, useWhen } from '../animal/describe';
import { photoSource } from '../animal/photo';
import { capital, reasonsOf } from './explain';
import { MatchPlaces } from './MatchPlaces';
import styles from './Match.module.css';

export const DECISIONS = {
  PENDING: null,
  ACCEPTED: 'accepted',
  REJECTED: 'rejected',
  UNSURE: 'unsure',
  BLOCKED: null,
  CLOSED: null,
} as const;

interface Props {
  report: OwnerLostReport;
  match: OwnerMatch;
  onDecide: (decision: Decision) => void;
  onChange: () => void;
  /** A draft can only say "no" and "not sure". */
  canAccept?: boolean;
  busy?: boolean;
  /** Heading level: the first thing on its own screen, or one of a list. */
  level?: 'h1' | 'h2';
  /** Shows where it was. One card alone: a list of maps would weigh too much. */
  withMap?: boolean;
}

export function useSightingTitle() {
  const t = useTranslations('match');
  const text = useAnimalText();

  return (match: OwnerMatch, name: string) => {
    const { sighting } = match;
    const noun = text.noun(sighting).toLowerCase();
    const place = sighting.areaLabel;
    const sex = text.sexOf(sighting.sex);
    if (sighting.shelter) {
      return t('shelterTitle', { shelter: sighting.shelter.name, noun, name, sex });
    }
    if (sighting.inCustody) return t('heldTitle', { noun, name, sex });
    return place ? t('seenTitle', { noun, place, sex }) : t('seenTitleNowhere', { noun, sex });
  };
}

export function MatchCard({
  report,
  match,
  onDecide,
  onChange,
  canAccept = true,
  busy = false,
  level: Heading = 'h2',
  withMap = false,
}: Props) {
  const t = useTranslations('match');
  const locale = useLocale();
  const text = useAnimalText();
  const when = useWhen();
  const titleOf = useSightingTitle();
  const { sighting } = match;
  const name = report.name ?? t('yourAnimal');
  const [mine] = report.photos;
  const mapped = withMap && sighting.location !== null;
  const moment = when.short(sighting.occurredAt, sighting.location);
  // Without a town, how far it was still says something about where.
  const place =
    sighting.areaLabel ??
    (match.explanation &&
      t('fromLoss', {
        distance: capital(MATCHING_TEXTS[locale].distance[match.explanation.distanceBand]),
        name,
      }));
  const reasons = reasonsOf(match, { locale, name });
  const summary = text.summary(sighting);
  const details = text.details(sighting);
  // "A dog." says nothing that the title has not.
  const described = details.length > 0 || summary !== text.noun(sighting);

  return (
    <article className={styles.card}>
      <Heading className={styles.title}>{titleOf(match, name)}</Heading>
      <p className={styles.meta}>
        {/* The title of a shelter's animal already says who has it. */}
        {[moment, place, !sighting.shelter && t(sighting.inCustody ? 'held' : 'seen')]
          .filter(Boolean)
          .join(' · ')}
      </p>

      <div className={styles.sides}>
        <div className={styles.photos}>
          {mine && sighting.photo ? (
            <PhotoCompare
              photos={[
                {
                  ...photoSource(mine),
                  alt: t('photoMine', { name }),
                  title: name,
                  detail: t('fromProfile'),
                },
                {
                  ...photoSource(sighting.photo),
                  alt: t('photoTheirs'),
                  title: t('theSighting'),
                  detail: moment,
                },
              ]}
            />
          ) : (
            <div className={`${styles.lonely} ${mapped ? styles.brief : ''}`}>
              {sighting.photo ? (
                <Photo {...photoSource(sighting.photo)} alt={t('photoTheirs')} priority />
              ) : (
                <p>{t('noPhoto')}</p>
              )}
            </div>
          )}
          {mapped && <MatchPlaces report={report} match={match} />}
        </div>
        <div className={styles.reasons}>
          {(match.fit.outOfTime || match.fit.outOfRange) && (
            <ul className={styles.misfit}>
              {match.fit.outOfTime && <li>{t('beforeLoss', { name })}</li>}
              {match.fit.outOfRange && (
                <li>{t('tooFar', { km: FILTERS.maxDistanceMeters / 1000, name })}</li>
              )}
            </ul>
          )}

          {match.score === null ? (
            <p>{MATCHING_TEXTS[locale].reasons.NOT_COMPARABLE}</p>
          ) : (
            <MatchExplanation
              score={match.score}
              sameChip={match.chip === 'SAME'}
              agrees={reasons.agrees}
              doubts={reasons.doubts}
            />
          )}

          {described && <p>{[`${summary}.`, ...details].join(' ')}</p>}
          {(sighting.comment || sighting.marksNote) && (
            <blockquote className={styles.quote}>
              {[sighting.marksNote, sighting.comment].filter(Boolean).map((words) => (
                <p key={words}>«{words}»</p>
              ))}
            </blockquote>
          )}

          {/* Said before answering: here "it is mine" is a question to the shelter. */}
          {sighting.shelter && match.status !== 'ACCEPTED' && (
            <p>{t('atShelter', { shelter: sighting.shelter.name })}</p>
          )}

          {match.status === 'BLOCKED' || match.status === 'CLOSED' ? (
            <p className={styles.blocked}>
              {match.status === 'BLOCKED'
                ? MATCHING_TEXTS[locale].reasons.CONFIRMED_ELSEWHERE
                : t('closed')}
            </p>
          ) : (
            <div className={`${styles.answers} ${Heading === 'h1' ? styles.pinned : ''}`}>
              {/* The contact may need a yes from whoever saw it, asked only once. */}
              {match.contactRequest && (
                <p className={styles.blocked} role="status">
                  {CONTACT_REQUEST_TEXTS[locale][match.contactRequest.state]}
                </p>
              )}
              <DecisionButtons
                key={match.id}
                name={name}
                canAccept={canAccept && !match.contactRequest}
                revealsContact={sighting.inCustody}
                decision={DECISIONS[match.status]}
                busy={busy}
                onDecide={onDecide}
                onChange={onChange}
              />
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

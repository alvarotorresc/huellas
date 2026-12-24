// What this does, told three times: the steps of each side, a whole case, and how it
// can end.
import { appConfig } from '@huellas/shared';
import { CheckCircle, Question } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { ButtonLink } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { ExampleTag } from '../../ui/ExampleTag';
import { PackCharacter } from '../../ui/pack/PackCharacter';
import { Photo } from '../../ui/Photo';
import { Section } from '../../ui/Section';
import { StatusTag } from '../../ui/StatusTag';
import { happenings } from '../shell/places';
import { useRoutes } from '../shell/routes';
import { Shell } from '../shell/Shell';
import { EXAMPLES } from './examples';
import styles from './HowItWorks.module.css';

const CASE = [
  { key: 'escape', photo: EXAMPLES.toby },
  { key: 'publish', photo: EXAMPLES.tobyFace },
  { key: 'seen', photo: EXAMPLES.tobySeen },
  { key: 'found', photo: EXAMPLES.tobyFound },
  { key: 'home', photo: EXAMPLES.tobyHome },
] as const;

export function HowItWorksPage() {
  const t = useTranslations('howItWorks');

  return (
    <Shell current="howItWorks">
      <Section className={styles.start}>
        <h1>{t('title')}</h1>
        <p className={styles.lead}>{t('lead', { brand: appConfig.displayName })}</p>
        <div className={styles.sides}>
          <Side side="lost" />
          <Side side="found" />
        </div>
      </Section>
      <Section surface="tint" labelledBy="case-title">
        <h2 id="case-title">{t('caseTitle')}</h2>
        <p className={styles.note}>
          {t('caseLead')} <ExampleTag />
        </p>
        <Case />
      </Section>
      <Section labelledBy="like-title">
        <Likeness />
      </Section>
      <Section surface="home" labelledBy="end-title">
        <h2 id="end-title">{t('endTitle')}</h2>
        <Ending />
      </Section>
    </Shell>
  );
}

/** The steps of whoever looks for an animal, or of whoever comes across one. */
function Side({ side }: { side: 'lost' | 'found' }) {
  const t = useTranslations('howItWorks');
  const shell = useTranslations('shell');
  const steps = t.raw(side) as { title: string; text: string }[];
  const ways = happenings(useRoutes()).filter(({ key }) => (key === 'lost') === (side === 'lost'));

  return (
    <Card className={styles.side}>
      <h2>{t(`${side}Title`)}</h2>
      <ol className={styles.steps}>
        {steps.map(({ title, text }) => (
          <li key={title}>
            <h3>{title}</h3>
            <p>{text}</p>
          </li>
        ))}
      </ol>
      <div className={styles.ways}>
        {ways.map(({ key, href }) => (
          <ButtonLink
            key={key}
            inline
            href={href}
            variant={side === 'lost' ? 'primary' : 'secondary'}
          >
            {shell(`happened.${key}`)}
          </ButtonLink>
        ))}
      </div>
    </Card>
  );
}

function Case() {
  const t = useTranslations('howItWorks');

  return (
    <ol className={styles.case}>
      {CASE.map(({ key, photo }) => (
        <li key={key} data-moment={key}>
          <p className={styles.when}>{t(`case.${key}.when`)}</p>
          <span className={styles.picture}>
            <Photo {...photo} alt={t(`case.${key}.photo`)} />
            {key === 'home' && (
              <span className={styles.witness} aria-hidden="true">
                <PackCharacter character="alleycat" mood="happy" look={[0.4, 0.8]} />
              </span>
            )}
          </span>
          <div>
            <h3>{t(`case.${key}.title`)}</h3>
            <p>{t(`case.${key}.text`)}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function Likeness() {
  const t = useTranslations('howItWorks');
  const match = useTranslations('match');
  const agrees = t.raw('likeAgrees') as string[];

  return (
    <div className={styles.likeness}>
      <div>
        <h2 id="like-title">{t('likeTitle')}</h2>
        <p className={styles.lead}>{t('likeLead')}</p>
        <p>{t('likeMeaning')}</p>
        <p>{t('likeChip')}</p>
      </div>
      <Card className={styles.match}>
        <ExampleTag />
        <div className={styles.pair}>
          <figure>
            <Photo {...EXAMPLES.toby} alt="" />
            <figcaption>{t('likeMine')}</figcaption>
          </figure>
          <figure>
            <Photo {...EXAMPLES.tobySeen} alt="" />
            <figcaption>{t('likeTheirs')}</figcaption>
          </figure>
        </div>
        <p className={styles.score}>
          <b>85 %</b> {match('high')}
        </p>
        <ul className={styles.facts}>
          {agrees.map((text) => (
            <li key={text} data-tone="green">
              <CheckCircle weight="bold" aria-hidden="true" />
              {text}
            </li>
          ))}
          <li data-tone="amber">
            <Question weight="bold" aria-hidden="true" />
            {t('likeDoubt')}
          </li>
        </ul>
      </Card>
    </div>
  );
}

/** Coming home is what this is for: it takes the room, and the rest stands aside. */
function Ending() {
  const t = useTranslations('howItWorks');
  const then = t.raw('homeThen') as string[];
  const still = t.raw('still') as { day: string; text: string }[];

  return (
    <div className={styles.ending}>
      <article className={styles.home}>
        <div className={styles.scene}>
          <div className={styles.pack} aria-hidden="true">
            <PackCharacter character="mongrel" mood="happy" look={[0.5, 0.8]} />
            <PackCharacter character="dachshund" mood="happy" look={[0.3, 0.8]} />
            <PackCharacter character="alleycat" mood="happy" look={[-0.6, 0.8]} />
          </div>
          <Photo {...EXAMPLES.tobyHome} alt={t('case.home.photo')} />
        </div>
        <div className={styles.back}>
          <StatusTag status="home" />
          <h3>{t('homeTitle')}</h3>
          <p>{t('homeLead')}</p>
          <ul className={styles.facts}>
            {then.map((text) => (
              <li key={text} data-tone="green">
                <CheckCircle weight="bold" aria-hidden="true" />
                {text}
              </li>
            ))}
          </ul>
        </div>
      </article>
      <div className={styles.others}>
        <article>
          <h3>{t('stillTitle')}</h3>
          <p>{t('stillLead')}</p>
          <ol className={styles.days}>
            {still.map(({ day, text }) => (
              <li key={day}>
                <b>{day}</b>
                <span>{text}</span>
              </li>
            ))}
          </ol>
        </article>
        <article>
          <h3>{t('otherTitle')}</h3>
          <p>{t('otherText')}</p>
        </article>
      </div>
    </div>
  );
}

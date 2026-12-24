// The front door, for whoever arrives without knowing what this is: what it does, what
// is on it, how it works, what happens with what one writes and who is behind.
import { appConfig } from '@huellas/shared';
import { Code, Eye, HandCoins, LockSimple } from '@phosphor-icons/react/dist/ssr';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { WEB_URL } from '../../api/config';
import { ButtonLink } from '../../ui/Button';
import { ExampleTag } from '../../ui/ExampleTag';
import { IconTile } from '../../ui/IconTile';
import { PackCharacter } from '../../ui/pack/PackCharacter';
import { Photo } from '../../ui/Photo';
import { Questions } from '../../ui/Questions';
import { Section } from '../../ui/Section';
import { EXAMPLES } from '../info/examples';
import { JsonLd } from '../info/JsonLd';
import { FIRST_QUESTIONS, MoneyHighlight, useQuestions } from '../info/questions';
import { useRich } from '../info/rich';
import { HAPPENING_ICONS } from '../shell/place-icons';
import { happenings } from '../shell/places';
import { useRoutes } from '../shell/routes';
import { Shell } from '../shell/Shell';
import { AnimalsSection } from './AnimalsSection';
import { Comeback } from './Comeback';
import { ExampleReport } from './ExampleReport';
import styles from './Home.module.css';
import { SheltersSection } from './SheltersSection';
import { ZoneExample } from './ZoneExample';

export function HomeView() {
  const locale = useLocale();
  const meta = useTranslations('meta');

  return (
    <Shell current="home">
      <Hero />
      <AnimalsSection />
      <Steps />
      <Privacy />
      <SheltersSection />
      <Section className={styles.last} labelledBy="questions-title">
        <Doubts />
        <Who />
      </Section>
      <JsonLd
        data={{
          '@type': 'WebSite',
          name: appConfig.displayName,
          description: meta('description'),
          url: `${WEB_URL}/${locale}`,
          inLanguage: locale,
        }}
      />
    </Shell>
  );
}

function Hero() {
  const t = useTranslations('home');
  const shell = useTranslations('shell');
  const routes = useRoutes();

  return (
    <div className={styles.hero} data-surface="warm">
      <div className={styles.what}>
        <Comeback />
        <div className={styles.intro}>
          <h1>{t('title')}</h1>
          <p>{t('lead')}</p>
        </div>
        <p className={styles.otherWays}>{t('otherWays')}</p>
        <div className={styles.doors}>
          {happenings(routes).map(({ key, href }) => {
            const Icon = HAPPENING_ICONS[key];
            return (
              <ButtonLink
                key={key}
                inline
                href={href}
                variant={key === 'lost' ? 'primary' : 'secondary'}
                icon={<Icon weight="bold" aria-hidden="true" />}
              >
                {shell(`happened.${key}`)}
              </ButtonLink>
            );
          })}
        </div>
        <p className={styles.free}>{t('free')}</p>
      </div>
      <ExampleReport />
    </div>
  );
}

const STEPS = [
  { key: 'publish', photo: EXAMPLES.toby },
  { key: 'sighting', photo: EXAMPLES.tobySeen },
  { key: 'home', photo: EXAMPLES.tobyHome },
] as const;

function Steps() {
  const t = useTranslations('home');
  const routes = useRoutes();

  return (
    <Section surface="tint" labelledBy="steps-title">
      <h2 id="steps-title">{t('stepsTitle')}</h2>
      <p className={styles.under}>
        {t('stepsLead')} <ExampleTag>{t('stepsExample')}</ExampleTag>
      </p>
      <ol className={styles.steps}>
        {STEPS.map(({ key, photo }) => (
          <li key={key}>
            <span className={styles.picture}>
              <Photo {...photo} alt={t(`steps.${key}.photo`)} />
              {key === 'home' && (
                <span className={styles.witness} aria-hidden="true">
                  <PackCharacter character="alleycat" mood="happy" look={[-0.6, 0.8]} />
                </span>
              )}
            </span>
            <h3>{t(`steps.${key}.title`)}</h3>
            <p>{t(`steps.${key}.text`)}</p>
          </li>
        ))}
      </ol>
      <p className={styles.more}>
        <ButtonLink inline variant="secondary" href={routes.howItWorks}>
          {t('stepsMore')}
        </ButtonLink>
      </p>
    </Section>
  );
}

function Privacy() {
  const t = useTranslations('home');
  const routes = useRoutes();

  return (
    <Section className={styles.privacy} labelledBy="privacy-title">
      <div>
        <h2 id="privacy-title">{t('privacyTitle')}</h2>
        <p className={styles.lead}>{t('privacyLead')}</p>
        <div className={styles.seen}>
          <div>
            <h3>{t('publicTitle')}</h3>
            <ul>
              {(['animal', 'zone'] as const).map((key) => (
                <li key={key} data-tone="amber">
                  <Eye weight="bold" aria-hidden="true" />
                  {t(`public.${key}`)}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3>{t('privateTitle')}</h3>
            <ul>
              {(['point', 'contact', 'chip'] as const).map((key) => (
                <li key={key} data-tone="blue">
                  <LockSimple weight="bold" aria-hidden="true" />
                  {t(`private.${key}`)}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <p>
          {t('privacyPhone')} <Link href={routes.transparencyPart('data')}>{t('privacyMore')}</Link>
        </p>
      </div>
      <ZoneExample />
    </Section>
  );
}

function Doubts() {
  const t = useTranslations('home');
  const routes = useRoutes();
  const items = useQuestions(FIRST_QUESTIONS);

  return (
    <div>
      <h2 id="questions-title">{t('questionsTitle')}</h2>
      <div className={styles.money}>
        <MoneyHighlight />
      </div>
      <Questions items={items} />
      <p className={styles.more}>
        <Link href={routes.help} className={styles.textLink}>
          {t('questionsMore')}
        </Link>
      </p>
    </div>
  );
}

function Who() {
  const t = useTranslations('home');
  const routes = useRoutes();
  const rich = useRich();

  return (
    <aside className={styles.who} aria-labelledby="who-title" data-surface="warm">
      <h2 id="who-title">{t('whoTitle')}</h2>
      <p className={styles.motto}>{t('whoMotto')}</p>
      <p>{t('whoText', { brand: appConfig.displayName })}</p>
      <ul>
        <li>
          <IconTile icon={HandCoins} />
          <span>{t.rich('whoProfit', rich)}</span>
        </li>
        <li>
          <IconTile icon={Code} />
          <span>{t.rich('whoCode', rich)}</span>
        </li>
      </ul>
      <p>
        <Link href={routes.transparency} className={styles.textLink}>
          {t('whoMore')}
        </Link>
      </p>
      <div className={styles.asleep} aria-hidden="true">
        <PackCharacter character="loafcat" />
      </div>
    </aside>
  );
}

'use client';

import {
  Bell,
  BookmarkSimple,
  Dog,
  Eye,
  House,
  MapTrifold,
  Clock,
  Info,
  MagnifyingGlass,
  ShieldWarning,
  Stethoscope,
  HandHeart,
  HouseLine,
  LockSimple,
  MapPin,
} from '@phosphor-icons/react/dist/ssr';
import type { Color } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { useFeedback } from '../../platform/FeedbackContext';
import type { SoundName } from '../../platform/feedback';
import { BigAction } from '../../ui/BigAction';
import { AnswerChip, Block, Question, TopBar } from '../../ui/Block';
import { Breadcrumbs } from '../../ui/Breadcrumbs';
import { Button, ButtonLink, IconButton } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { ColorPicker } from '../../ui/ColorPicker';
import { ContactCard } from '../../ui/ContactCard';
import { DecisionButtons } from '../../ui/DecisionButtons';
import type { Decision } from '../../ui/DecisionButtons';
import { DraftCard } from '../../ui/DraftCard';
import { ExampleTag } from '../../ui/ExampleTag';
import { FacePointPicker } from '../../ui/FacePointPicker';
import type { Focal } from '../../ui/focal';
import { IconTile } from '../../ui/IconTile';
import { MarksPicker } from '../../ui/MarksPicker';
import type { Marks } from '../../ui/MarksPicker';
import { MatchExplanation } from '../../ui/MatchExplanation';
import { NavBar } from '../../ui/NavBar';
import { Highlight, MoneyNotice, Notice } from '../../ui/Notice';
import { OptionCard } from '../../ui/OptionCard';
import { DRAWINGS, PACK_CHARACTERS } from '../../ui/pack/drawings';
import { Homecoming } from '../../ui/pack/Homecoming';
import { PackCharacter } from '../../ui/pack/PackCharacter';
import type { PackMood } from '../../ui/pack/PackCharacter';
import { PhotoCompare } from '../../ui/PhotoCompare';
import { Questions } from '../../ui/Questions';
import { ReportCard, ReportCardSkeleton } from '../../ui/ReportCard';
import { Section as Band } from '../../ui/Section';
import { Segmented } from '../../ui/Segmented';
import { SensitivePhoto } from '../../ui/SensitivePhoto';
import { SightingCard } from '../../ui/SightingCard';
import { EmptyState, ErrorState, LoadingList, OfflineBanner } from '../../ui/States';
import { STATUS_ICONS, StatusTag } from '../../ui/StatusTag';
import type { Status } from '../../ui/StatusTag';
import { Switch } from '../../ui/Switch';
import { TextField } from '../../ui/TextField';
import { chooseTheme, useTheme } from '../../ui/theme';
import { ToastRegion } from '../../ui/Toast';
import type { ToastMessage } from '../../ui/Toast';
import { Flow, FlowHelp, StepHead } from '../shell/FlowFrame';
import { Shell } from '../shell/Shell';
import { NEARBY } from './data';
import { Maps } from './Maps';
import { placeholder } from './placeholders';
import { Section, State } from './Section';
import styles from './Showcase.module.css';

const PET = placeholder('dog', 1);
const SIGHTING = placeholder('dog', 3);
const nothing = () => undefined;
const TONES = ['coral', 'ruby', 'blue', 'amber', 'green'] as const;

function useAppearance() {
  const theme = useTheme();
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    if (reduced) root.dataset.motion = 'reduced';
    else delete root.dataset.motion;
  }, [reduced]);

  return { theme, reduced, setReduced };
}

function Appearance() {
  const t = useTranslations('showcase');
  const { theme, reduced, setReduced } = useAppearance();

  return (
    <header className={styles.header}>
      <h1>{t('title')}</h1>
      <p>{t('intro')}</p>
      <Segmented
        label={t('theme')}
        options={(['light', 'dark'] as const).map((value) => ({
          value,
          label: t(value),
        }))}
        value={theme}
        onChange={chooseTheme}
      />
      <Switch
        label={t('reduced')}
        detail={t('reducedDetail')}
        checked={reduced}
        onChange={setReduced}
      />
    </header>
  );
}

const SWATCHES = {
  grounds: ['background', 'tint', 'warm', 'surface', 'soft', 'field', 'floating', 'foot'],
  lines: ['line', 'border', 'underline'],
  words: ['text', 'text-muted', 'heading', 'error'],
  actions: ['action', 'action-pressed', 'strong'],
  states: ['lost', 'found', 'seen', 'home'],
  tones: TONES.flatMap((tone) => [`${tone}-soft`, `${tone}-ink`]),
};

const TYPES = [
  'title',
  'section',
  'subsection',
  'lead',
  'button',
  'label',
  'body',
  'data',
  'small',
] as const;

function Foundations() {
  const t = useTranslations('showcase');

  return (
    <Section id="color" title={t('sections.color')}>
      {(Object.keys(SWATCHES) as (keyof typeof SWATCHES)[]).map((group) => (
        <State key={group} name={t(`colors.${group}`)}>
          <ul className={styles.swatches}>
            {SWATCHES[group].map((name) => (
              <li key={name}>
                <span style={{ background: `var(--color-${name})` }} />
                {name}
              </li>
            ))}
          </ul>
        </State>
      ))}
      {TYPES.map((type) => (
        <p key={type} style={{ font: `var(--type-${type})` }}>
          {t('blocks.question')}
        </p>
      ))}
    </Section>
  );
}

function Buttons() {
  const t = useTranslations('showcase');

  return (
    <Section id="buttons" title={t('sections.buttons')}>
      <State name={t('normal')}>
        <Button>{t('buttons.accept')}</Button>
      </State>
      <State name={t('pressed')}>
        <Button data-show="pressed">{t('buttons.accept')}</Button>
      </State>
      <State name={t('focus')}>
        <Button data-show="focus">{t('buttons.accept')}</Button>
      </State>
      <State name={t('disabled')}>
        <Button disabled>{t('buttons.accept')}</Button>
      </State>
      <State name={t('loading')}>
        <Button loading loadingLabel={t('buttons.sending')}>
          {t('buttons.publish')}
        </Button>
      </State>
      <State name={t('error')}>
        <Button>{t('buttons.retry')}</Button>
      </State>
      <State name={t('normal')}>
        <Button variant="secondary">{t('buttons.secondary')}</Button>
      </State>
      <State name={t('pressed')}>
        <Button variant="secondary" data-show="pressed">
          {t('buttons.secondary')}
        </Button>
      </State>
      <State name={t('normal')}>
        <Button variant="text">{t('buttons.text')}</Button>
      </State>
      <State name={t('buttons.links')}>
        <ButtonLink href="#buttons" icon={<MagnifyingGlass weight="bold" aria-hidden="true" />}>
          {t('blocks.lostTitle')}
        </ButtonLink>
        <ButtonLink href="#buttons" variant="secondary" small inline>
          {t('buttons.small')}
        </ButtonLink>
      </State>
      <State name={t('normal')}>
        <IconButton label={t('buttons.bookmark')}>
          <BookmarkSimple weight="bold" aria-hidden="true" />
        </IconButton>
        <IconButton solid label={t('buttons.bookmark')}>
          <BookmarkSimple weight="fill" aria-hidden="true" />
        </IconButton>
      </State>
    </Section>
  );
}

function Fields() {
  const t = useTranslations('showcase');

  return (
    <Section id="fields" title={t('sections.fields')}>
      <TextField
        label={t('fields.phone')}
        type="tel"
        placeholder="600 000 000"
        hint={t('fields.phoneHint')}
        privateHint
      />
      <TextField label={t('fields.focused')} defaultValue="600 000" data-show="focus" />
      <TextField label={t('fields.wrong')} defaultValue="600" error={t('fields.wrongError')} />
      <TextField label={t('fields.disabled')} defaultValue={t('fields.fromProfile')} disabled />
      <TextField
        label={t('fields.chip')}
        defaultValue="941 000 000 000 000"
        inputMode="numeric"
        readOnly
        pending={t('fields.checking')}
      />
      <TextField
        multiline
        label={t('fields.comment')}
        placeholder={t('fields.commentPlaceholder')}
      />
    </Section>
  );
}

function Choices() {
  const t = useTranslations('showcase');
  const [colors, setColors] = useState<Color[]>(['TAN', 'WHITE']);
  const [marks, setMarks] = useState<Marks>({ marks: ['LIMPS'], noMarksSeen: false });
  const [size, setSize] = useState<'small' | 'medium' | 'large'>('medium');

  return (
    <Section id="choices" title={t('sections.choices')}>
      <ColorPicker value={colors} onChange={setColors} />
      <Segmented
        label={t('size')}
        options={(['small', 'medium', 'large'] as const).map((value) => ({
          value,
          label: t(`sizes.${value}`),
        }))}
        value={size}
        onChange={setSize}
      />
      <MarksPicker value={marks} onChange={setMarks} />
    </Section>
  );
}

function Cards() {
  const t = useTranslations('showcase');
  const [first, second] = NEARBY;

  return (
    <>
      <Section id="tags" title={t('sections.tags')}>
        <div className={styles.row}>
          {(Object.keys(STATUS_ICONS) as Status[]).map((status) => (
            <StatusTag key={status} status={status} />
          ))}
        </div>
      </Section>
      <Section id="cards" title={t('sections.cards')}>
        <ReportCard {...first!} onSelect={nothing} />
        <ReportCard {...second!} onSelect={nothing} data-show="pressed" />
        <ReportCardSkeleton />
        <ReportCard {...NEARBY[2]!} photo={{ src: 'data:image/png;base64,broken' }} />
      </Section>
      <Section id="sightings" title={t('sections.sightings')}>
        {(['pending', 'accepted', 'rejected', 'unsure'] as const).map((status, index) => (
          <SightingCard
            key={status}
            status={status}
            place={NEARBY[index]!.place.split(',')[0]!}
            time={NEARBY[index]!.time}
            score={[85, 100, 25, 78][index]}
            photo={NEARBY[index]!.photo}
            onSelect={nothing}
          />
        ))}
      </Section>
    </>
  );
}

/** Four in a row, as on a page that is wide enough. */
function Grid() {
  const t = useTranslations('showcase');

  return (
    <Section id="grid" title={t('sections.grid')} wide>
      <div className={styles.tiles}>
        {NEARBY.slice(0, 4).map((item) => (
          <ReportCard key={item.id} {...item} layout="tile" onSelect={nothing} />
        ))}
      </div>
    </Section>
  );
}

function Words() {
  const t = useTranslations('showcase');

  return (
    <>
      <Section id="notices" title={t('sections.notices')}>
        <MoneyNotice />
        <Notice icon={Info} tone="amber">
          <p>{t('notices.amber')}</p>
        </Notice>
        <Notice icon={Stethoscope} tone="blue">
          <p>{t('notices.blue')}</p>
        </Notice>
        <Notice icon={HouseLine} tone="green">
          <p>{t('notices.green')}</p>
        </Notice>
        <Highlight icon={ShieldWarning} title={t('notices.highlight')}>
          <p>{t('notices.highlightBody')}</p>
        </Highlight>
      </Section>
      <Section id="questions" title={t('sections.questions')}>
        <Questions
          items={[
            {
              question: t('questions.time'),
              answer: <p>{t('questions.timeAnswer')}</p>,
              icon: Clock,
            },
            {
              question: t('questions.phone'),
              answer: <p>{t('questions.phoneAnswer')}</p>,
              icon: LockSimple,
              tone: 'blue',
            },
          ]}
        />
      </Section>
      <Section id="small" title={t('sections.small')}>
        <State name={t('small.crumbs')}>
          <Breadcrumbs path={[{ label: t('small.back'), href: '#small' }]} />
          <Breadcrumbs
            path={[
              { label: t('nav.home'), href: '#small' },
              { label: t('small.help'), href: '#questions' },
            ]}
            current={t('small.here')}
          />
        </State>
        <State name={t('small.example')}>
          <div className={styles.row}>
            <ExampleTag />
            <ExampleTag>{t('small.exampleData')}</ExampleTag>
          </div>
        </State>
        <State name={t('small.tiles')}>
          <div className={styles.row}>
            {TONES.map((tone) => (
              <IconTile key={tone} icon={Bell} tone={tone} />
            ))}
          </div>
        </State>
        <State name={t('small.card')}>
          <Card>
            <p>{t('small.cardBody')}</p>
          </Card>
        </State>
      </Section>
    </>
  );
}

const BANDS = [undefined, 'tint', 'warm', 'home'] as const;

/** From side to side, outside the columns of this page. */
function Bands() {
  const t = useTranslations('showcase');

  return (
    <div id="bands">
      {BANDS.map((surface) => (
        <Band key={surface ?? 'plain'} surface={surface}>
          <div className={styles.band}>
            <h2>{t(`bands.${surface ?? 'plain'}`)}</h2>
            <p>{t('bands.body')}</p>
            <Card>
              <p>{t('small.cardBody')}</p>
            </Card>
          </div>
        </Band>
      ))}
    </div>
  );
}

/** The frame of the forms, with the two things that go beside a question. */
function FlowSample() {
  const t = useTranslations('showcase');
  const [step, setStep] = useState(2);

  return (
    <div id="flow">
      <Flow
        title={t('flow.title')}
        lead={t('flow.lead')}
        steps={{
          names: [t('flow.animal'), t('flow.photo'), t('flow.traits'), t('flow.place')],
          current: step,
          onStep: setStep,
        }}
        aside={
          <>
            <ReportCard {...NEARBY[0]!} layout="tile" onSelect={nothing} />
            <FlowHelp title={t('flow.help')} more={{ label: t('flow.more'), href: '#flow' }}>
              {t('flow.helpBody')}
            </FlowHelp>
          </>
        }
      >
        <StepHead title={t('blocks.question')} onBack={nothing}>
          {t('blocks.help')}
        </StepHead>
        <div className={styles.fields}>
          <TextField multiline label={t('fields.comment')} />
          <Button inline onClick={() => setStep(Math.min(step + 1, 5))}>
            {t('flow.next')}
          </Button>
        </div>
      </Flow>
    </div>
  );
}

function Comparison() {
  const t = useTranslations('showcase');

  return (
    <Section id="compare" title={t('sections.compare')}>
      <PhotoCompare
        photos={[
          {
            ...PET,
            alt: t('compare.petAlt'),
            title: t('compare.pet'),
            detail: t('compare.petDetail'),
          },
          {
            ...SIGHTING,
            alt: t('compare.sightingAlt'),
            title: t('compare.sighting'),
            detail: t('compare.sightingDetail'),
          },
        ]}
      />
      <MatchExplanation
        score={78}
        agrees={[t('compare.agreeColor'), t('compare.agreeTime')]}
        doubts={[t('compare.doubtCollar')]}
      />
      <MatchExplanation
        score={25}
        agrees={[t('compare.agreeTime')]}
        doubts={[t('compare.doubtSize')]}
      />
      <MatchExplanation score={100} sameChip agrees={[t('compare.agreeChip')]} doubts={[]} />
    </Section>
  );
}

function Decide({ initial = null, armed = false }: { initial?: Decision | null; armed?: boolean }) {
  const t = useTranslations('showcase');
  const [decision, setDecision] = useState(initial);

  return (
    <DecisionButtons
      name={t('compare.pet')}
      revealsContact
      initiallyArmed={armed}
      decision={decision}
      onDecide={setDecision}
      onChange={() => setDecision(null)}
    />
  );
}

function Decisions() {
  const t = useTranslations('showcase');

  return (
    <Section id="decision" title={t('sections.decision')}>
      <Decide />
      <Decide armed />
      <Decide initial="accepted" />
      <Decide initial="rejected" />
      <Decide initial="unsure" />
    </Section>
  );
}

function Toasts() {
  const t = useTranslations('showcase');
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [news, setNews] = useState<ToastMessage | null>(null);
  const feedback = useFeedback();

  const rejected = (): ToastMessage => ({
    id: crypto.randomUUID(),
    message: t('toast.rejected'),
    actionLabel: t('toast.undo'),
    onAction: () => setToast({ id: 'undone', message: t('toast.undone') }),
  });

  return (
    <Section id="toast" title={t('sections.toast')}>
      <div className={styles.contained}>
        <ToastRegion toast={toast ?? rejected()} onDismiss={() => setToast(null)} />
      </div>
      <Button variant="secondary" onClick={() => setToast(rejected())}>
        {t('toast.show')}
      </Button>
      <Button
        variant="secondary"
        onClick={() => {
          feedback.play('held');
          feedback.vibrate('held');
          setNews({
            id: crypto.randomUUID(),
            message: t('toast.news'),
            actionLabel: t('toast.see'),
          });
        }}
      >
        {t('toast.showNews')}
      </Button>
      <ToastRegion toast={news} onDismiss={() => setNews(null)} placement="top" />
    </Section>
  );
}

function Navigation() {
  const t = useTranslations('showcase');

  return (
    <Section id="nav" title={t('sections.nav')}>
      <NavBar
        items={[
          { key: 'home', label: t('nav.home'), href: '#nav', icon: House, current: true },
          { key: 'map', label: t('nav.map'), href: '#map-sheet', icon: MapTrifold },
          { key: 'pet', label: t('nav.pet'), href: '#sightings', icon: Dog, badge: true },
          { key: 'zones', label: t('nav.zones'), href: '#map-area', icon: Bell },
        ]}
      />
    </Section>
  );
}

function Photos() {
  const t = useTranslations('showcase');
  const [focal, setFocal] = useState<Focal | null>(PET.focal);

  return (
    <Section id="photos" title={t('sections.photos')}>
      <FacePointPicker src={PET.src} name={t('compare.pet')} value={focal} onChange={setFocal} />
      <SensitivePhoto {...SIGHTING} alt={t('compare.sightingAlt')} />
    </Section>
  );
}

function States() {
  const t = useTranslations('showcase');
  const [retrying, setRetrying] = useState(false);

  return (
    <Section id="states" title={t('sections.states')}>
      <LoadingList message={t('states.searching')} count={2} />
      <EmptyState
        companion
        title={t('states.quietTitle')}
        body={t('states.quietBody')}
        action={<Button>{t('states.widen')}</Button>}
      />
      <ErrorState
        title={t('states.failTitle')}
        body={t('states.failBody')}
        retryLabel={t('buttons.retry')}
        retrying={retrying}
        retryingLabel={t('buttons.sending')}
        onRetry={() => {
          setRetrying(true);
          setTimeout(() => setRetrying(false), 1200);
        }}
      >
        <DraftCard photo={PET} title={t('compare.pet')} note={t('states.unsent')} failed />
      </ErrorState>
      <OfflineBanner draft />
      <DraftCard photo={PET} title={t('compare.pet')} note={t('states.draft')} />
    </Section>
  );
}

function Blocks() {
  const t = useTranslations('showcase');
  const [night, setNight] = useState(true);

  return (
    <Section id="blocks" title={t('sections.blocks')}>
      <Block>
        <TopBar onBack={nothing} onClose={nothing} />
        <div className={styles.answers}>
          <AnswerChip
            media={
              <span className={styles.thumb} style={{ backgroundImage: `url("${PET.src}")` }} />
            }
            label={t('blocks.photoReady')}
            onClick={nothing}
          />
          <AnswerChip
            media={<MapPin weight="bold" />}
            label={t('states.searching')}
            onClick={nothing}
          />
        </div>
        <Question title={t('blocks.question')}>{t('blocks.help')}</Question>
      </Block>
      <div className={styles.doors}>
        <BigAction
          tone="lost"
          title={t('blocks.lostTitle')}
          detail={t('blocks.lostDetail')}
          icon={MagnifyingGlass}
          href="#blocks"
        />
        <BigAction
          tone="found"
          title={t('blocks.foundTitle')}
          detail={t('blocks.foundDetail')}
          icon={Eye}
          href="#blocks"
        />
      </div>
      <OptionCard
        icon={Eye}
        title={t('blocks.loose')}
        detail={t('blocks.looseDetail')}
        onClick={nothing}
      />
      <OptionCard
        icon={HandHeart}
        title={t('blocks.withMe')}
        detail={t('blocks.withMeDetail')}
        onClick={nothing}
      />
      <div className={styles.night} data-surface="warm">
        <Switch
          label={t('blocks.night')}
          detail={t(night ? 'blocks.nightOn' : 'blocks.nightOff')}
          checked={night}
          onChange={setNight}
        />
        <div className={styles.siesta}>
          <PackCharacter
            character="loafcat"
            mood={night ? 'asleep' : 'calm'}
            look={night ? [0, 0] : [0.3, -0.9]}
          />
        </div>
      </div>
    </Section>
  );
}

function Contact() {
  const t = useTranslations('showcase');

  return (
    <Section id="contact" title={t('sections.contact')}>
      <ContactCard
        name={t('contact.name')}
        district={t('contact.district')}
        phone="600 000 000"
        email="lucia@ejemplo.es"
        photo={SIGHTING}
      />
    </Section>
  );
}

function Pack() {
  const t = useTranslations('showcase');
  const names = useTranslations('pack');
  const [mood, setMood] = useState<PackMood>('calm');
  const [look, setLook] = useState<[number, number]>([0, 0]);

  return (
    <Section id="pack" title={t('sections.pack')} wide>
      <Segmented
        label={t('sections.pack')}
        options={(['calm', 'attentive', 'happy', 'asleep'] as const).map((value) => ({
          value,
          label: t(`pack.${value}`),
        }))}
        value={mood}
        onChange={setMood}
      />
      <p>{t('pack.look')}</p>
      <ul className={styles.pack} data-surface="warm">
        {PACK_CHARACTERS.map((character) => (
          <li key={character}>
            <button
              type="button"
              className={styles.animal}
              style={{ aspectRatio: `${DRAWINGS[character].width} / 200` }}
              onClick={(event) => {
                const box = event.currentTarget.getBoundingClientRect();
                const at = (value: number, start: number, size: number) =>
                  Math.round((((value - start) / size) * 2 - 1) * 10) / 10;
                setLook([
                  at(event.clientX, box.left, box.width),
                  at(event.clientY, box.top, box.height),
                ]);
              }}
            >
              <PackCharacter character={character} mood={mood} look={look} />
              <span className="visually-hidden">{names(`${character}.name`)}</span>
            </button>
            <span>{names(`${character}.name`)}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Home() {
  const t = useTranslations('showcase');
  const [shown, setShown] = useState(0);

  return (
    <Section id="home" title={t('sections.home')}>
      <Button variant="secondary" onClick={() => setShown(shown + 1)}>
        {t('homecoming.show')}
      </Button>
      <Homecoming
        key={shown}
        name={t('compare.pet')}
        photo={PET}
        celebrate={shown > 0}
        onShare={nothing}
        onSave={nothing}
      >
        {t('homecoming.summary')}
      </Homecoming>
    </Section>
  );
}

const SOUNDS: SoundName[] = ['sighting', 'held', 'home'];
const HAPTICS = ['tick', 'tap', 'success', 'error'] as const;

function SoundAndTouch() {
  const t = useTranslations('showcase');
  const feedback = useFeedback();

  return (
    <Section id="feedback" title={t('sections.feedback')}>
      {SOUNDS.map((sound) => (
        <Button key={sound} variant="secondary" onClick={() => feedback.play(sound)}>
          {t(`feedback.${sound}`)}
        </Button>
      ))}
      {HAPTICS.map((haptic) => (
        <Button key={haptic} variant="text" onClick={() => feedback.vibrate(haptic)}>
          {t(`feedback.${haptic}`)}
        </Button>
      ))}
    </Section>
  );
}

/** Every component of the design system, in every state. */
export function Showcase() {
  return (
    <Shell>
      <div className={styles.page}>
        <Appearance />
        <div className={styles.grid}>
          <Foundations />
          <Buttons />
          <Fields />
          <Choices />
          <Cards />
          <Comparison />
          <Decisions />
          <Toasts />
          <Navigation />
          <Photos />
          <States />
          <Blocks />
          <Contact />
          <Home />
          <SoundAndTouch />
          <Pack />
          <Grid />
          <Words />
          <Maps />
        </div>
      </div>
      <FlowSample />
      <Bands />
    </Shell>
  );
}

'use client';

import {
  Bell,
  BookmarkSimple,
  Dog,
  Eye,
  House,
  MapTrifold,
  Megaphone,
  HandHeart,
  MapPin,
} from '@phosphor-icons/react/dist/ssr';
import type { Color } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { useFeedback } from '../../platform/FeedbackContext';
import type { SoundName } from '../../platform/feedback';
import { BigAction } from '../../ui/BigAction';
import { AnswerChip, Block, Question, TopBar } from '../../ui/Block';
import { Wordmark } from '../../ui/brand/Wordmark';
import { Button, IconButton } from '../../ui/Button';
import { ColorPicker } from '../../ui/ColorPicker';
import { ContactCard } from '../../ui/ContactCard';
import { DecisionButtons } from '../../ui/DecisionButtons';
import type { Decision } from '../../ui/DecisionButtons';
import { DraftCard } from '../../ui/DraftCard';
import { FacePointPicker } from '../../ui/FacePointPicker';
import type { Focal } from '../../ui/focal';
import { MarksPicker } from '../../ui/MarksPicker';
import type { Marks } from '../../ui/MarksPicker';
import { MatchExplanation } from '../../ui/MatchExplanation';
import { NavBar } from '../../ui/NavBar';
import { OptionCard } from '../../ui/OptionCard';
import { DRAWINGS, PACK_CHARACTERS } from '../../ui/pack/drawings';
import { Homecoming } from '../../ui/pack/Homecoming';
import { PackCharacter } from '../../ui/pack/PackCharacter';
import type { PackMood } from '../../ui/pack/PackCharacter';
import { StepDachshund } from '../../ui/pack/StepDachshund';
import { PhotoCompare } from '../../ui/PhotoCompare';
import { ReportCard, ReportCardSkeleton } from '../../ui/ReportCard';
import { Segmented } from '../../ui/Segmented';
import { SensitivePhoto } from '../../ui/SensitivePhoto';
import { SightingCard } from '../../ui/SightingCard';
import { EmptyState, ErrorState, LoadingList, OfflineBanner } from '../../ui/States';
import { STATUS_ICONS, StatusTag } from '../../ui/StatusTag';
import type { Status } from '../../ui/StatusTag';
import { Switch } from '../../ui/Switch';
import { TextField } from '../../ui/TextField';
import { ToastRegion } from '../../ui/Toast';
import type { ToastMessage } from '../../ui/Toast';
import { NEARBY } from './data';
import { Maps } from './Maps';
import { placeholder } from './placeholders';
import { Section, State } from './Section';
import styles from './Showcase.module.css';

const PET = placeholder('dog', 1);
const SIGHTING = placeholder('dog', 3);
const nothing = () => undefined;

function useAppearance() {
  const [theme, setTheme] = useState<'system' | 'light' | 'dark'>('system');
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'system') delete root.dataset.theme;
    else root.dataset.theme = theme;
    if (reduced) root.dataset.motion = 'reduced';
    else delete root.dataset.motion;
  }, [theme, reduced]);

  return { theme, setTheme, reduced, setReduced };
}

function Appearance() {
  const t = useTranslations('showcase');
  const { theme, setTheme, reduced, setReduced } = useAppearance();

  return (
    <header className={styles.header}>
      <Wordmark />
      <h1>{t('title')}</h1>
      <p>{t('intro')}</p>
      <Segmented
        label={t('theme')}
        options={(['system', 'light', 'dark'] as const).map((value) => ({
          value,
          label: t(value),
        }))}
        value={theme}
        onChange={setTheme}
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

const SWATCHES = [
  'salmon',
  'garnet',
  'background',
  'surface',
  'soft',
  'line',
  'border',
  'text',
  'text-muted',
  'action',
  'lost',
  'home',
  'home-soft',
  'blush',
];

const TYPES = ['poster', 'title', 'section', 'button', 'body', 'data', 'small'];

function Foundations() {
  const t = useTranslations('showcase');

  return (
    <Section id="color" title={t('sections.color')}>
      <ul className={styles.swatches}>
        {SWATCHES.map((name) => (
          <li key={name}>
            <span style={{ background: `var(--color-${name})` }} />
            {name}
          </li>
        ))}
      </ul>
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
        <TopBar onBack={nothing} step={{ step: 2, total: 4 }} />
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
        <StepDachshund step={2} />
      </Block>
      <Block className={styles.doors}>
        <div className={styles.hero}>
          <p className={styles.headline}>{t('blocks.what')}</p>
          <div className={styles.heroPet}>
            <PackCharacter character="podenco" look={[-0.5, 1]} peek blink />
          </div>
        </div>
        <BigAction
          tone="lost"
          title={t('blocks.lostTitle')}
          detail={t('blocks.lostDetail')}
          icon={Megaphone}
          href="#blocks"
        />
        <BigAction
          tone="found"
          title={t('blocks.foundTitle')}
          detail={t('blocks.foundDetail')}
          icon={Eye}
          href="#blocks"
        />
      </Block>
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
      <div className={styles.night} data-surface="block">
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
      <ul className={styles.pack} data-surface="block">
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
    <main className={styles.page}>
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
        <Maps />
      </div>
    </main>
  );
}

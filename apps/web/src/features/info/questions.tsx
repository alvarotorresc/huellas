// The questions people ask, with the icon that guides the eye down to each one.
import {
  ArrowCounterClockwise,
  Bell,
  CalendarBlank,
  Camera,
  Clock,
  Eye,
  HandCoins,
  HouseLine,
  LockSimple,
  MapPin,
  Megaphone,
  PencilSimple,
  Phone,
  ShieldWarning,
  Trash,
  UserCircle,
  Users,
} from '@phosphor-icons/react/dist/ssr';
import type { Icon } from '@phosphor-icons/react';
import { useTranslations } from 'next-intl';
import { Highlight, useMoneyWarning } from '../../ui/Notice';
import type { QuestionItem } from '../../ui/Questions';
import type { Tone } from '../../ui/tone';
import { useRich } from './rich';

const LOOKS = {
  price: { icon: HandCoins, tone: 'coral' },
  account: { icon: UserCircle, tone: 'coral' },
  loose: { icon: Eye, tone: 'amber' },
  someoneElse: { icon: Users, tone: 'coral' },
  whoSees: { icon: LockSimple, tone: 'blue' },
  home: { icon: HouseLine, tone: 'green' },
  howSoon: { icon: Clock, tone: 'coral' },
  noPhoto: { icon: Camera, tone: 'coral' },
  changing: { icon: PencilSimple, tone: 'coral' },
  howLong: { icon: CalendarBlank, tone: 'coral' },
  isItMine: { icon: Eye, tone: 'amber' },
  mistake: { icon: ArrowCounterClockwise, tone: 'amber' },
  chat: { icon: Phone, tone: 'amber' },
  address: { icon: MapPin, tone: 'blue' },
  phone: { icon: Phone, tone: 'blue' },
  erasing: { icon: Trash, tone: 'blue' },
} as const satisfies Record<string, { icon: Icon; tone: Tone }>;

export type QuestionKey = keyof typeof LOOKS;

/** What whoever has just arrived wants to know. */
export const FIRST_QUESTIONS = [
  'price',
  'account',
  'loose',
  'someoneElse',
  'whoSees',
  'home',
] as const satisfies readonly QuestionKey[];

/** The rest, by what they are about. */
export const TOPICS = [
  {
    key: 'publishing',
    icon: Megaphone,
    tone: 'coral',
    questions: ['howSoon', 'noPhoto', 'changing', 'howLong'],
  },
  { key: 'sightings', icon: Bell, tone: 'amber', questions: ['isItMine', 'mistake', 'chat'] },
  { key: 'privacy', icon: LockSimple, tone: 'blue', questions: ['address', 'phone', 'erasing'] },
] as const satisfies readonly {
  key: string;
  icon: Icon;
  tone: Tone;
  questions: readonly QuestionKey[];
}[];

export const ALL_QUESTIONS: readonly QuestionKey[] = [
  ...TOPICS.flatMap(({ questions }) => questions),
  ...FIRST_QUESTIONS,
];

export function useQuestions(keys: readonly QuestionKey[]): QuestionItem[] {
  const t = useTranslations('questions');
  const rich = useRich();

  return keys.map((key) => ({
    ...LOOKS[key],
    question: t(`${key}.question`),
    answer: <p>{t.rich(`${key}.answer`, rich)}</p>,
  }));
}

/** What matters most among the questions: in sight, with nothing to open. */
export function MoneyHighlight() {
  const t = useTranslations('help.money');
  const rich = useRich();
  const warning = useMoneyWarning();

  return (
    <Highlight icon={ShieldWarning} title={t('title')}>
      <p>
        <strong>{warning}</strong>
      </p>
      <p>{t.rich('text', rich)}</p>
    </Highlight>
  );
}

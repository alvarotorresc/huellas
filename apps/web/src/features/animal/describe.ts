// An animal in words, from its closed fields. Grammar follows the sex when known.
import { CATALOG_TEXTS } from '@huellas/shared';
import type {
  CoatLength,
  CollarColor,
  CollarStatus,
  Color,
  LatLng,
  Mark,
  Sex,
  Size,
  Species,
} from '@huellas/shared';
import { useLocale, useTranslations } from 'next-intl';
import { momentText, recencyText } from './time';

export interface Described {
  species: Species;
  sex?: Sex | null;
  breedKey?: string | null;
  size?: Size | null;
  colors?: Color[];
  coatLength?: CoatLength | null;
  collar?: CollarStatus | null;
  collarColor?: CollarColor | null;
  marks?: Mark[];
}

export type SightingKind = 'SEEN' | 'IN_CUSTODY';

export type Trait = 'what' | 'size' | 'color' | 'coat' | 'collar' | 'marks';

export function useAnimalText() {
  const locale = useLocale();
  const t = useTranslations('animal');
  const catalog = CATALOG_TEXTS[locale];
  const sexOf = (sex?: Sex | null) => (sex === 'FEMALE' ? 'female' : 'other');

  const noun = ({ species, sex }: Described) => t('noun', { species, sex: sexOf(sex) });

  /** `Perro mestizo mediano, marrón y blanco`. */
  const summary = (animal: Described) => {
    const sex = sexOf(animal.sex);
    const breed =
      animal.breedKey === 'mixed'
        ? t('mixed', { sex })
        : animal.breedKey
          ? catalog.breeds[animal.species][animal.breedKey]?.toLocaleLowerCase(locale)
          : undefined;
    const first = [noun(animal), breed, animal.size && t('size', { size: animal.size, sex })]
      .filter(Boolean)
      .join(' ');
    const colors = (animal.colors ?? []).map((color) => t('color', { color, sex }));
    return colors.length
      ? `${first}, ${new Intl.ListFormat(locale, { type: 'conjunction' }).format(colors)}`
      : first;
  };

  const marksOf = ({ marks = [] }: Described) =>
    marks
      .filter((mark) => mark !== 'OTHER')
      .map((mark) => catalog.marks.values[mark].toLocaleLowerCase(locale));

  /** Coat, collar and marks, each as a sentence. */
  const details = (animal: Described): string[] => {
    const sentences: string[] = [];
    if (animal.coatLength) sentences.push(t('coat', { length: animal.coatLength }));
    if (animal.collar === 'NO') sentences.push(t('noCollar'));
    if (animal.collar === 'YES') {
      const color = animal.collarColor;
      if (!color || color === 'OTHER') sentences.push(t('collar'));
      else if (color === 'MULTICOLOR') sentences.push(t('collarMany'));
      else {
        const word = catalog.collarColors.values[color].toLocaleLowerCase(locale);
        sentences.push(t('collarOf', { color: word }));
      }
    }
    const marks = marksOf(animal);
    if (marks.length) {
      sentences.push(t('marks', { list: new Intl.ListFormat(locale).format(marks) }));
    }
    return sentences;
  };

  /** What to look at to know it, one line each. Only what somebody wrote down. */
  const traits = (animal: Described): { key: Trait; value: string }[] => {
    const sex = sexOf(animal.sex);
    const breed = animal.breedKey && catalog.breeds[animal.species][animal.breedKey];
    const marks = marksOf(animal);
    const { collar, collarColor } = animal;
    const plain = !collarColor || collarColor === 'OTHER';
    const rows: [Trait, string | null | undefined][] = [
      ['what', breed && `${noun(animal)}, ${breed.toLocaleLowerCase(locale)}`],
      ['size', animal.size && t('size', { size: animal.size, sex })],
      [
        'color',
        new Intl.ListFormat(locale).format(
          (animal.colors ?? []).map((color) => t('color', { color, sex })),
        ),
      ],
      ['coat', animal.coatLength && catalog.coatLengths.values[animal.coatLength]],
      [
        'collar',
        collar === 'NO'
          ? t('trait.noCollar')
          : collar === 'YES'
            ? plain
              ? t('trait.someCollar')
              : catalog.collarColors.values[collarColor]
            : null,
      ],
      ['marks', marks.length ? new Intl.ListFormat(locale).format(marks) : null],
    ];
    return rows.flatMap(([key, value]) =>
      value ? [{ key, value: value.charAt(0).toLocaleUpperCase(locale) + value.slice(1) }] : [],
    );
  };

  /** The name, or what it is and what happened to it. */
  const titleOf = (animal: Described & { name?: string | null }, kind?: SightingKind) =>
    animal.name ??
    t('unnamed', { noun: noun(animal), kind: kind ?? 'LOST', sex: sexOf(animal.sex) });

  return { noun, summary, details, traits, titleOf, sexOf };
}

/** When something happened, as the lists and the pages say it. */
export function useWhen() {
  const t = useTranslations('when');

  const short = (iso: string, point?: LatLng | null) => {
    const { recency, time, weekday, date } = recencyText(iso, point);
    return recency === 'week'
      ? t('weekday', { weekday, time })
      : recency === 'older'
        ? date
        : t(recency, { time });
  };

  return {
    short,
    /** The same in the middle of a sentence: `hoy, 16:40`. */
    inline(iso: string, point?: LatLng | null) {
      const text = short(iso, point);
      return text.charAt(0).toLocaleLowerCase('es') + text.slice(1);
    },
    full(iso: string, point?: LatLng | null) {
      return momentText(iso, point);
    },
  };
}

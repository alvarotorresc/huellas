import { describe, expect, it } from 'vitest';
import messages from '../../../messages/es.json';
import reading from '../../../messages/es.reading.json';
import { GUIDES } from '../shell/routes';
import { MOST, plain, saysSomething, search } from './search';
import type { Entry } from './search';

const { ignored } = messages.help.search;
const words = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'object'
      ? Object.values(value ?? {})
          .map(words)
          .join(' ')
      : '';

const entries: Entry[] = [
  ...GUIDES.map((guide) => ({
    kind: 'guide' as const,
    title: messages.help.guides[guide].title,
    text: messages.help.guides[guide].lead,
    keywords: reading.guides[guide].keywords,
    body: words(reading.guides[guide].sections),
  })),
  ...Object.values(messages.questions).map(({ question, answer }) => ({
    kind: 'question' as const,
    title: question,
    text: answer,
  })),
];

const guide = (key: (typeof GUIDES)[number]) => messages.help.guides[key].title;
const question = (key: keyof typeof messages.questions) => messages.questions[key].question;
const found = (query: string) => search(entries, query, ignored).map(({ title }) => title);

describe('looking for help', () => {
  // As people write it: what has happened to them, with no accents and in a hurry.
  it.each([
    ['se me ha escapado el perro', guide('first-hour')],
    ['mi gata no aparece', guide('first-hour')],
    ['PERDÍ A MI GATO', guide('first-hour')],
    ['me he encontrado un perro en la calle, ¿qué hago?', guide('found')],
    ['quiero quedarme con el gato que he recogido', guide('found')],
    ['me piden dinero por devolverme a mi perro', guide('scams')],
    ['alguien quiere que le haga un bizum', guide('scams')],
    ['donde pongo los carteles', guide('posters')],
    ['somos una asociacion y queremos apuntarnos', guide('shelters')],
    ['cuanto cuesta', question('price')],
    ['no tengo ninguna foto', question('noPhoto')],
    ['quiero borrar mi cuenta', question('erasing')],
    ['quien puede ver mi telefono', question('phone')],
    ['me he equivocado al avisar', question('mistake')],
  ])('should answer «%s» among the first', (query, title) => {
    expect(found(query).slice(0, 3)).toContain(title);
  });

  it('should find nothing for what is not about this', () => {
    expect(found('receta de croquetas')).toEqual([]);
  });

  it('should not take for a question the words that say nothing', () => {
    expect(saysSomething('qué hago con el chip', ignored)).toBe(true);
    expect(saysSomething('qué hago si', ignored)).toBe(false);
    expect(saysSomething('  ', ignored)).toBe(false);
    expect(found('qué hago si')).toEqual([]);
  });

  it('should give a few, not everything', () => {
    expect(found('animal').length).toBeLessThanOrEqual(MOST);
  });

  it('should read without accents or capitals', () => {
    expect(plain('¿PERDÍ a mi Ñu?')).toBe('¿perdi a mi nu?');
  });
});

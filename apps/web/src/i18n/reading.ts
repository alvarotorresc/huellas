import type { Messages } from 'next-intl';

/**
 * The texts of the pages to read, in a file of their own. Those pages are drawn on
 * the server, so their words do not travel again as data, nor to any other page.
 * Every one of these is a namespace of `messages/es.reading.json`.
 */
export const READING_NAMESPACES = [
  'guides',
  'howItWorks',
  'transparency',
  'credits',
  'legal',
] as const;

const isReading = (name: string) => (READING_NAMESPACES as readonly string[]).includes(name);

/** What the interactive components need, which is what every page carries. */
export const interactiveTexts = (messages: Messages): Partial<Messages> =>
  Object.fromEntries(Object.entries(messages).filter(([name]) => !isReading(name)));

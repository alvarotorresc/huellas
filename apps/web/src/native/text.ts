// The texts that only the application needs, by key like every other.
import { appConfig, DEFAULT_LOCALE } from '@huellas/shared';
import { createTranslator } from 'next-intl';
import messages from './messages.es.json';

const translate = createTranslator({ locale: DEFAULT_LOCALE, messages });

export const text = (key: Parameters<typeof translate>[0]): string =>
  translate(key, { brand: appConfig.displayName });

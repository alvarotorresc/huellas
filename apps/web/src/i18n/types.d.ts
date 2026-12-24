import type { Locale } from '@huellas/shared';
import type messages from '../../messages/es.json';
import type reading from '../../messages/es.reading.json';
import type showcase from '../features/showcase/messages.es.json';

// Makes a missing translation key a type error.
declare module 'next-intl' {
  interface AppConfig {
    Locale: Locale;
    // The sample page adds its own texts, only for itself.
    Messages: typeof messages & typeof reading & { showcase: typeof showcase };
  }
}

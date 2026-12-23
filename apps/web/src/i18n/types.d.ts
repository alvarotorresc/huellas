import type { Locale } from '@huellas/shared';
import type messages from '../../messages/es.json';

// Makes a missing translation key a type error.
declare module 'next-intl' {
  interface AppConfig {
    Locale: Locale;
    Messages: typeof messages;
  }
}

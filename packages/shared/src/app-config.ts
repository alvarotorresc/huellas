/**
 * The only place where the product name, the short code prefix, the application
 * identifier and the domain are written. Everything else imports them from here.
 *
 * The identifier and the domain are placeholders until the real ones are
 * registered. The identifier cannot change once an app is published.
 */
export const appConfig = {
  displayName: 'Huellas',
  /** Shown in front of short codes. Only the code itself is stored. */
  codePrefix: 'H',
  applicationId: 'org.example.huellas',
  domain: 'example.org',
  /** Where anybody can read the code, which its licence asks to be said. */
  sourceUrl: 'https://github.com/alvarotorresc/huellas',
} as const;

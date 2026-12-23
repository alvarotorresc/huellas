/**
 * The only place where the product name, the application identifier and the
 * domain are written. Everything else imports them from here.
 *
 * The identifier and the domain are placeholders until the real ones are
 * registered. The identifier cannot change once an app is published.
 */
export const appConfig = {
  displayName: 'Huellas',
  applicationId: 'org.example.huellas',
  domain: 'example.org',
} as const;

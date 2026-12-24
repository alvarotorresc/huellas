// What the web serves at `/.well-known/assetlinks.json`, so that Android opens its
// links in the application: the identifier and the certificates that sign it.
import { appConfig } from '@huellas/shared';

const FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;

/** `null` without a certificate: an empty statement would only be refused. */
export function assetLinks(fingerprints: string | undefined): object[] | null {
  const signed = (fingerprints ?? '')
    .split(',')
    .map((value) => value.trim().toUpperCase())
    .filter((value) => FINGERPRINT.test(value));
  if (signed.length === 0) return null;

  return [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: appConfig.applicationId,
        sha256_cert_fingerprints: signed,
      },
    },
  ];
}

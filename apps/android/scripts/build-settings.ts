// What a build of the app is made with: where it talks to and how it is numbered.

export type Variant = 'debug' | 'release';

export interface Addresses {
  apiUrl: string;
  webUrl: string;
}

/**
 * A debug build reaches the API of the computer through `adb reverse`; a release
 * one the domain of the product, and only over HTTPS.
 */
export function addressesFor(
  variant: Variant,
  env: { API_URL?: string; WEB_URL?: string },
  domain: string,
): Addresses {
  const defaults =
    variant === 'debug'
      ? { apiUrl: 'http://localhost:3101', webUrl: 'http://localhost:3100' }
      : { apiUrl: `https://api.${domain}`, webUrl: `https://${domain}` };
  const addresses = {
    apiUrl: env.API_URL || defaults.apiUrl,
    webUrl: env.WEB_URL || defaults.webUrl,
  };
  for (const address of Object.values(addresses)) {
    const { protocol } = new URL(address);
    if (protocol !== 'https:' && (variant === 'release' || protocol !== 'http:')) {
      throw new Error(`${address} must be served over HTTPS in a ${variant} build`);
    }
  }
  return addresses;
}

/** `1.2.3` is 10203, so that each version is above the one before. */
export function versionCodeOf(version: string, override?: string): number {
  if (override) {
    if (!/^[1-9]\d*$/.test(override)) throw new Error(`Not a version code: ${override}`);
    return Number(override);
  }
  const match = /^(\d+)\.(\d{1,2})\.(\d{1,2})$/.exec(version);
  const code = match
    ? Number(match[1]) * 10_000 + Number(match[2]) * 100 + Number(match[3])
    : Number.NaN;
  if (!(code > 0)) throw new Error(`Not a version that can be published: ${version}`);
  return code;
}

/** The lines of a Java properties file. */
export function properties(values: Record<string, string | number>): string {
  return Object.entries(values)
    .map(([key, value]) => {
      const escaped = String(value).replaceAll('\\', '\\\\').replaceAll('\n', '\\n');
      return `${key}=${escaped}\n`;
    })
    .join('');
}

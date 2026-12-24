// Where an address of the product leads inside the application: the links of the
// emails and of the posters, and the tap on a notification.
import { appConfig, DEFAULT_LOCALE, formatCode, parseCode } from '@huellas/shared';
import { WEB_URL } from '../api/config';
import { routesFor } from '../features/shell/routes';

export interface Target {
  href: string;
  /** The screen reads the address when it starts, so it is loaded anew. */
  reload: boolean;
}

const ORIGINS = [`https://${appConfig.domain}`, new URL(WEB_URL).origin];

const open = (href: string): Target => ({ href, reload: false });

function reportOf(value: string): string | null {
  if (!value.toUpperCase().startsWith(`${appConfig.codePrefix}-`)) return null;
  const code = parseCode(value, appConfig.codePrefix);
  return code && formatCode(code, appConfig.codePrefix);
}

/** `null` for an address that is not ours, which is never followed. */
export function targetOf(address: string, origins = ORIGINS): Target | null {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  if (!origins.includes(url.origin)) return null;

  const routes = routesFor(DEFAULT_LOCALE, 'static');
  // The token of an email stays in the fragment, which no server sees.
  if (url.pathname === '/e') return { href: `/e${url.hash}`, reload: true };

  const parts = url.pathname.split('/').filter(Boolean);
  if (parts[0] === 'n' && parts.length === 2) {
    return open(`/n?id=${encodeURIComponent(parts[1]!)}`);
  }
  const localised = parts[0] === DEFAULT_LOCALE;
  const [first, second, ...rest] = localised ? parts.slice(1) : parts;

  const code = first ? reportOf(first) : null;
  if (code && rest.length === 0) {
    if (!second) return open(routes.report(code));
    if (second === 'poster') return open(routes.poster(code));
  }
  if (!localised) return open(routes.home);
  if (first === 'shelters' && second) return open(routes.shelter(encodeURIComponent(second)));
  return open(`${url.pathname}${url.search}`);
}

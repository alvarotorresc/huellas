// The token of the link of an email. It leaves the address bar as soon as the
// screen is up, and is held while the tab lives so that reloading does not lose it.
import { appConfig } from '@huellas/shared';

const NAME = `${appConfig.applicationId}:email-link`;

/**
 * The token after the `#`, which no server ever sees, or the one held. It only
 * reads, so that it can be called while rendering.
 */
export function readFragment(): string {
  const fragment = window.location.hash.slice(1);
  try {
    if (!fragment) return window.sessionStorage.getItem(NAME) ?? '';
    window.sessionStorage.setItem(NAME, fragment);
  } catch {
    // Without storage, reloading the page means opening the email again.
  }
  return fragment;
}

/** Takes the token out of the address bar. In an effect: the router listens to it. */
export function hideFragment(): void {
  if (window.location.hash) window.history.replaceState(null, '', window.location.pathname);
}

/**
 * Holds a token that did not come in an address, for the screen of the links to
 * read. `false` when there is no storage to hold it in.
 */
export function holdFragment(token: string): boolean {
  try {
    window.sessionStorage.setItem(NAME, token);
    return true;
  } catch {
    return false;
  }
}

/** Once used or spent, it is not wanted again. */
export function releaseFragment(): void {
  try {
    window.sessionStorage.removeItem(NAME);
  } catch {
    // Nothing was held.
  }
}

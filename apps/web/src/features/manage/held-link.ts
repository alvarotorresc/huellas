// The token of the link of an email. It leaves the address bar as soon as it is
// read, and is held while the tab lives so that reloading does not lose it.
import { appConfig } from '@huellas/shared';

const NAME = `${appConfig.applicationId}:email-link`;

/** The token after the `#`, which no server ever sees, or the one held. */
export function readFragment(): string {
  const fragment = window.location.hash.slice(1);
  try {
    if (!fragment) return window.sessionStorage.getItem(NAME) ?? '';
    window.sessionStorage.setItem(NAME, fragment);
  } catch {
    // Without storage, reloading the page means opening the email again.
    if (!fragment) return '';
  }
  window.history.replaceState(null, '', window.location.pathname);
  return fragment;
}

/** Once used or spent, it is not wanted again. */
export function releaseFragment(): void {
  try {
    window.sessionStorage.removeItem(NAME);
  } catch {
    // Nothing was held.
  }
}

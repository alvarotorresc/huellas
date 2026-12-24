// What the browser may keep for this application. Private windows and full disks
// make every call fail, and nothing here is essential enough to stop for that.
import { appConfig } from '@huellas/shared';

const keyOf = (name: string) => `${appConfig.applicationId}:${name}`;

export function readStored(name: string): string | null {
  try {
    return window.localStorage.getItem(keyOf(name));
  } catch {
    return null;
  }
}

/** Answers whether it was kept. */
export function writeStored(name: string, value: string): boolean {
  try {
    window.localStorage.setItem(keyOf(name), value);
    return true;
  } catch {
    return false;
  }
}

export function removeStored(name: string): void {
  try {
    window.localStorage.removeItem(keyOf(name));
  } catch {
    // There is nothing to remove from a storage that cannot be opened.
  }
}

// What is read after the page opens was not there when the browser looked for the
// part of the address after `#`, so it is looked for again once it is.
import { useEffect, useRef } from 'react';

/** Goes to the element named by the address, once, when `ready`. */
export function useHashTarget(id: string | ((hash: string) => boolean), ready: boolean): void {
  const doneRef = useRef(false);

  useEffect(() => {
    if (!ready || doneRef.current) return;
    doneRef.current = true;
    const hash = window.location.hash.slice(1);
    if (typeof id === 'string' ? hash !== id : !id(hash)) return;
    const target = document.getElementById(hash);
    target?.scrollIntoView?.({ block: 'start' });
    target
      ?.querySelector<HTMLElement>('h2[tabindex], h3[tabindex]')
      ?.focus({ preventScroll: true });
  }, [id, ready]);
}

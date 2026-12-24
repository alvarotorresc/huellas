// What is far down the page and dear to bring waits until somebody gets close to it.
import { useEffect, useRef, useState } from 'react';

/** About a screen before it is reached. */
const MARGIN = '600px';

/** Whether the element has ever been close to what is in sight. */
export function useNear<Element extends HTMLElement>() {
  const ref = useRef<Element>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    if (near || !ref.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setNear(true);
      },
      { rootMargin: MARGIN },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [near]);

  return { ref, near };
}

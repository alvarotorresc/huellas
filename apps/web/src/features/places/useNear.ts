'use client';

import { useCallback, useState } from 'react';

/**
 * Whether the reader has got near an element, for what is heavy and further down
 * the page. The first thing it says is the `ref` of that element.
 */
export function useNear<Watched extends Element>() {
  const [near, setNear] = useState(false);

  const watch = useCallback((element: Watched) => {
    if (typeof IntersectionObserver === 'undefined') {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNear(true);
          observer.disconnect();
        }
      },
      { rootMargin: '100px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return [watch, near] as const;
}

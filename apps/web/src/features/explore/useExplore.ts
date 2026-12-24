// The list of what is around a point, page by page. While a new search travels,
// what was there stays on screen. The first one does not wait for anybody to stop
// moving: nobody is.
import type { ExploreCard } from '@huellas/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { explore } from '../../api/public';
import type { ExploreParams } from '../../api/public';

interface Result {
  key: string;
  cards: ExploreCard[];
  cursor: string | null;
  error?: unknown;
}

export function useExplore(params: ExploreParams | null, pauseMs = 0) {
  const key = params && JSON.stringify(params);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result>();
  const [loadingMore, setLoadingMore] = useState(false);
  const answeredRef = useRef(false);

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        explore(JSON.parse(key) as ExploreParams, { signal: controller.signal }).then(
          ({ data, meta }) => {
            answeredRef.current = true;
            setResult({ key, cards: data, cursor: meta?.nextCursor ?? null });
          },
          (error: unknown) => {
            if (controller.signal.aborted) return;
            answeredRef.current = true;
            setResult({ key, cards: [], cursor: null, error });
          },
        );
      },
      answeredRef.current ? pauseMs : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, attempt, pauseMs]);

  const current = result?.key === key ? result : undefined;

  const more = useCallback(async () => {
    if (!current?.cursor) return;
    setLoadingMore(true);
    try {
      const { data, meta } = await explore({
        ...(JSON.parse(current.key) as ExploreParams),
        cursor: current.cursor,
      });
      setResult((old) =>
        old?.key === current.key
          ? { ...old, cards: [...old.cards, ...data], cursor: meta?.nextCursor ?? null }
          : old,
      );
    } catch (error) {
      setResult((old) => (old?.key === current.key ? { ...old, error } : old));
    } finally {
      setLoadingMore(false);
    }
  }, [current]);

  const retry = useCallback(() => {
    setResult(undefined);
    setAttempt((n) => n + 1);
  }, []);

  return {
    /** Of this search, or of the previous one while it travels. */
    cards: result?.cards,
    loading: Boolean(key) && !current,
    error: current?.error,
    hasMore: Boolean(current?.cursor),
    loadingMore,
    more,
    retry,
  };
}

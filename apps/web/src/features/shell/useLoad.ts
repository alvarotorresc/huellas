// Something read from the API when the screen opens: what came, or why not.
import { useCallback, useEffect, useState } from 'react';

interface State<Data> {
  data?: Data;
  error?: unknown;
}

/** `load` must not change between renders. `null` waits, for instance to sign in. */
export function useLoad<Data>(load: ((signal: AbortSignal) => Promise<Data>) | null) {
  const [state, setState] = useState<State<Data>>({});
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!load) return;
    const controller = new AbortController();
    load(controller.signal).then(
      (data) => setState({ data }),
      (error: unknown) => {
        // What was already on screen stays there.
        if (!controller.signal.aborted) setState((old) => ({ data: old.data, error }));
      },
    );
    return () => controller.abort();
  }, [load, attempt]);

  // Coming back with a connection, or to the tab, reads it again.
  useEffect(() => {
    const again = () => {
      if (document.visibilityState === 'visible') setAttempt((n) => n + 1);
    };
    window.addEventListener('online', again);
    document.addEventListener('visibilitychange', again);
    return () => {
      window.removeEventListener('online', again);
      document.removeEventListener('visibilitychange', again);
    };
  }, []);

  return {
    ...state,
    reload: useCallback(() => setAttempt((n) => n + 1), []),
    set: useCallback((data: Data) => setState({ data }), []),
  };
}

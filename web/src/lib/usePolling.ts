import { useEffect, useState } from 'react';

interface PollingState<T> {
  data: T | undefined;
  error: Error | undefined;
  loading: boolean;
}

/**
 * Calls `load` now and then every `intervalMs`, keeping the latest result.
 * Re-runs from scratch whenever `key` changes (e.g. a different device ID).
 */
export function usePolling<T>(
  load: () => Promise<T>,
  intervalMs: number,
  key = '',
): PollingState<T> {
  const [state, setState] = useState<PollingState<T>>({
    data: undefined,
    error: undefined,
    loading: true,
  });

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    const tick = async () => {
      try {
        const data = await load();
        if (!cancelled) setState({ data, error: undefined, loading: false });
      } catch (err) {
        if (!cancelled) {
          setState((prev) => ({ ...prev, error: err as Error, loading: false }));
        }
      }
      // Schedule the next poll only after this one finished: requests never pile up.
      if (!cancelled) timer = setTimeout(tick, intervalMs);
    };
    void tick();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // `load` is usually an inline arrow function; `key` says when it really changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intervalMs, key]);

  return state;
}

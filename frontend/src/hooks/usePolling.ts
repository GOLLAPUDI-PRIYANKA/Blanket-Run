import { useCallback, useEffect, useRef, useState } from 'react';
import { releaseExpiredClaims } from '../api/mutations';

export const POLL_MS = 4000;

export function usePolling<T>(
  fetcher: () => Promise<T>,
  intervalMs = POLL_MS,
): { data: T | undefined; error: string | null; refresh: () => void } {
  const [data, setData]   = useState<T | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick]   = useState(0);
  const inFlight          = useRef(false);

  // Wrap fetcher in a stable callback so the effect dep array stays stable
  // while always calling the latest version of fetcher.
  const fetcherRef = useRef(fetcher);
  useEffect(() => { fetcherRef.current = fetcher; });

  const refresh = useCallback(() => setTick(n => n + 1), []);

  useEffect(() => {
    let alive = true;
    const run = async () => {
      if (inFlight.current) return;
      inFlight.current = true;
      try {
        void releaseExpiredClaims();
        const result = await fetcherRef.current();
        if (alive) { setData(result); setError(null); }
      } catch (e) {
        if (alive) setError((e as Error).message ?? 'Failed to load.');
      } finally {
        inFlight.current = false;
      }
    };
    void run();
    const id = setInterval(run, intervalMs);
    return () => { alive = false; clearInterval(id); };
  }, [intervalMs, tick]);

  return { data, error, refresh };
}

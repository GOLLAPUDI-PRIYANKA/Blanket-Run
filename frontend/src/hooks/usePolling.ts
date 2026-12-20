import { useEffect, useRef, useState } from 'react';
import { releaseExpiredClaims } from '../api/mutations';

export const POLL_MS = 4000;

export function usePolling<T>(
  fetcher: () => Promise<T>,
  intervalMs = POLL_MS,
): { data: T | undefined; error: string | null; refresh: () => void } {
  const [data, setData]   = useState<T | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const fetchRef          = useRef(fetcher);
  fetchRef.current        = fetcher;
  const inFlight          = useRef(false);
  const [tick, setTick]   = useState(0);

  const refresh = () => setTick(n => n + 1);

  useEffect(() => {
    let alive = true;
    const run = async () => {
      if (inFlight.current) return;
      inFlight.current = true;
      try {
        // Fire-and-forget expiry sweep on every tick
        void releaseExpiredClaims();
        const result = await fetchRef.current();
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intervalMs, tick]);

  return { data, error, refresh };
}

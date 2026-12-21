import { useEffect, useRef } from 'react';

/** Calls `callback` every `intervalMs` while `enabled`, skipping ticks while the tab is hidden. */
export function usePolling(callback: () => void | Promise<void>, intervalMs: number, enabled: boolean): void {
  const savedCallback = useRef(callback);

  useEffect(() => {
    savedCallback.current = callback;
  });

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let timer: number | undefined;

    const tick = async () => {
      if (document.visibilityState === 'visible') await savedCallback.current();
      if (!cancelled) timer = window.setTimeout(tick, intervalMs);
    };

    timer = window.setTimeout(tick, intervalMs);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [enabled, intervalMs]);
}

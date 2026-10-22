import { useEffect, useRef } from 'react';

/** Opt-in development overlay measures browser frame intervals during real navigation input. */
export function useNavigationProfile(active: boolean) {
  const output = useRef<HTMLOutputElement>(null);
  const enabled = import.meta.env.DEV && new URLSearchParams(location.search).has('profile');
  useEffect(() => {
    if (!enabled || !active) return;
    let frame = 0,
      previous = performance.now();
    const samples: number[] = [];
    const tick = (now: number) => {
      samples.push(now - previous);
      previous = now;
      const sorted = [...samples].sort((a, b) => a - b);
      if (output.current)
        output.current.textContent = `Navigation: ${samples.length} frames · avg ${(samples.reduce((a, b) => a + b, 0) / samples.length).toFixed(1)}ms · p95 ${sorted[Math.floor((sorted.length - 1) * 0.95)].toFixed(1)}ms`;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [enabled, active]);
  return { enabled, output };
}

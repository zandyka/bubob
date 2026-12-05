import { useEffect, useRef, useState } from 'react';

/** Wall clock that ticks on the second boundary (or a frozen time for previews). */
export function useNow(fixed?: Date): Date {
  const [now, setNow] = useState(() => fixed ?? new Date());
  useEffect(() => {
    if (fixed) return;
    let timer = 0;
    const tick = () => {
      setNow(new Date());
      timer = window.setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
    };
    timer = window.setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
    return () => window.clearTimeout(timer);
  }, [fixed]);
  return fixed ?? now;
}

/**
 * Standby is designed on a 1600x900 canvas in rem units. Scaling the root font
 * size keeps the same composition on 1366x768 laptops and 4K monitors alike.
 * The standby window is its own renderer, so this never touches other windows.
 */
export function useRemScale(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    const root = document.documentElement;
    const prev = root.style.fontSize;
    const apply = () => {
      const s = Math.min(window.innerWidth / 1600, window.innerHeight / 900);
      root.style.fontSize = `${Math.max(11, Math.min(30, 16 * s)).toFixed(2)}px`;
    };
    apply();
    window.addEventListener('resize', apply);
    return () => {
      window.removeEventListener('resize', apply);
      root.style.fontSize = prev;
    };
  }, [enabled]);
}

/** Burn-in protection: drift the whole stage a few px every minute. */
export function usePixelShift(enabled: boolean): { x: number; y: number } {
  const [shift, setShift] = useState({ x: 0, y: 0 });
  useEffect(() => {
    if (!enabled) {
      setShift({ x: 0, y: 0 });
      return;
    }
    const id = window.setInterval(() => {
      const r = () => Math.round((Math.random() * 2 - 1) * 6);
      setShift({ x: r(), y: r() });
    }, 60_000);
    return () => window.clearInterval(id);
  }, [enabled]);
  return shift;
}

/**
 * Chrome is "awake" while the mouse moves; it falls asleep after `ms` of stillness.
 * Only flips state on transitions, so mouse movement never re-renders the tree.
 */
export function useChromeAwake(enabled: boolean, ms = 4000): [boolean, () => void] {
  const [awake, setAwake] = useState(true);
  const awakeRef = useRef(true);
  const timer = useRef(0);
  const wakeRef = useRef<() => void>(() => {});

  wakeRef.current = () => {
    if (!awakeRef.current) {
      awakeRef.current = true;
      setAwake(true);
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      awakeRef.current = false;
      setAwake(false);
    }, ms);
  };

  useEffect(() => {
    if (!enabled) return;
    const wake = () => wakeRef.current();
    wake();
    window.addEventListener('mousemove', wake, { passive: true });
    window.addEventListener('pointerdown', wake, { passive: true });
    window.addEventListener('keydown', wake);
    return () => {
      window.clearTimeout(timer.current);
      window.removeEventListener('mousemove', wake);
      window.removeEventListener('pointerdown', wake);
      window.removeEventListener('keydown', wake);
    };
  }, [enabled]);

  return [awake, () => wakeRef.current()];
}

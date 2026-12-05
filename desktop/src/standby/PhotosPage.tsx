import React, { useEffect, useState } from 'react';
import { hhmm, longDate } from './helpers';

interface PhotosPageProps {
  photos: string[];
  now: Date;
  active: boolean;
  /** Freeze on the first photo (static previews). */
  still?: boolean;
}

const HOLD_MS = 10_000;

/** Full-bleed photo frame: slow Ken Burns drift with a long crossfade, quiet clock in the corner. */
export const PhotosPage: React.FC<PhotosPageProps> = ({ photos, now, active, still }) => {
  // `shown` counts slides; each photo remembers the slide number it last started on,
  // so the incoming photo restarts its Ken Burns drift while the outgoing one keeps
  // drifting (no snap) as it fades away.
  const [shown, setShown] = useState(0);
  const [startedAt, setStartedAt] = useState<Record<number, number>>({ 0: 0 });
  const index = shown;
  // Bumped whenever the page comes into view so the drift starts fresh for the viewer.
  const [epoch, setEpoch] = useState(0);
  useEffect(() => {
    if (active) setEpoch((e) => e + 1);
  }, [active]);

  useEffect(() => {
    if (!active || still || photos.length < 2) return;
    const id = window.setInterval(() => {
      setShown((n) => n + 1);
    }, HOLD_MS);
    return () => window.clearInterval(id);
  }, [active, still, photos.length]);

  useEffect(() => {
    if (shown === 0 || photos.length === 0) return;
    setStartedAt((m) => ({ ...m, [shown % photos.length]: shown }));
  }, [shown, photos.length]);

  const current = photos.length ? index % photos.length : 0;

  return (
    <div className="absolute inset-0 overflow-hidden bg-black">
      {photos.map((src, i) => {
        const on = i === current;
        return (
          <div key={i} className="sb-photo absolute inset-0" style={{ opacity: on ? 1 : 0 }} aria-hidden={!on}>
            <img
              key={`${startedAt[i] ?? 'idle'}-${epoch}`}
              src={src}
              alt=""
              className={`w-full h-full object-cover ${
                !still && startedAt[i] !== undefined ? `sb-kb-${startedAt[i] % 4}` : ''
              }`}
              style={still || startedAt[i] === undefined ? { transform: 'scale(1.06)' } : undefined}
              draggable={false}
            />
          </div>
        );
      })}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(to top, rgba(0,0,0,0.62) 0%, rgba(0,0,0,0.12) 32%, rgba(0,0,0,0) 55%), linear-gradient(to bottom, rgba(0,0,0,0.42) 0%, rgba(0,0,0,0) 18%)',
        }}
      />
      <div className="absolute left-[5rem] bottom-[4.5rem] text-zinc-50 [text-shadow:0_0.25rem_2rem_rgba(0,0,0,0.45)]">
        <div className="font-display text-[6.5rem] leading-none font-[360] tracking-[-0.03em]">{hhmm(now)}</div>
        <div className="mt-2 text-[1.35rem] text-zinc-200/90">{longDate(now)}</div>
      </div>
      {photos.length > 1 && (
        <div className="absolute right-[5rem] bottom-[5.2rem] flex items-center gap-1.5">
          {photos.map((_, i) => (
            <span
              key={i}
              className={`h-[0.35rem] rounded-full transition-[width,background-color] duration-700 ${
                i === current ? 'w-[1.4rem] bg-white/85' : 'w-[0.35rem] bg-white/35'
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
};

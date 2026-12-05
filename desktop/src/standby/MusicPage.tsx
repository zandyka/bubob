import React, { useEffect, useRef, useState } from 'react';
import { Disc3, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import type { HubSnapshot } from '../../shared/types';
import { mmss } from './helpers';

interface MusicPageProps {
  snap: HubSnapshot;
  now: Date;
  active: boolean;
  onMedia: (action: 'play_pause' | 'next' | 'prev') => void;
}

export const MusicPage: React.FC<MusicPageProps> = ({ snap, now, active, onMedia }) => {
  const media = snap.media;
  const playing = media.active && media.status === 'playing';

  if (!media.active) {
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <div className="sb-rise flex flex-col items-center" data-active={active}>
          <div className="w-[11rem] h-[11rem] rounded-full sb-card flex items-center justify-center mb-9">
            <Disc3 className="w-[4.25rem] h-[4.25rem] text-zinc-600" strokeWidth={1.1} />
          </div>
          <div className="font-display text-[3.25rem] leading-tight text-zinc-100 font-[380]">Nothing playing</div>
          <div className="mt-3 text-[1.2rem] text-zinc-500 max-w-[30rem]">
            Start a song on Spotify or your phone and it will show up here, lyrics and all.
          </div>
          <button
            type="button"
            onClick={() => onMedia('play_pause')}
            className="mt-9 inline-flex items-center gap-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.11] ring-1 ring-inset ring-white/[0.08] px-6 py-3 text-[1.05rem] text-zinc-200 transition-colors"
          >
            <Play className="w-4.5 h-4.5 fill-current" />
            Resume last
          </button>
        </div>
      </div>
    );
  }

  const lines = snap.lyrics.lines;
  const hasSynced = snap.lyrics.synced && lines.length > 0;
  const elapsed = playing ? Math.max(0, (now.getTime() - media.timestamp) / 1000) : 0;
  const pos = Math.min(media.durationSec || Infinity, media.positionSec + Math.min(elapsed, 5));
  const pct = media.durationSec > 0 ? Math.min(1, pos / media.durationSec) : 0;

  return (
    <div className="absolute inset-0 overflow-hidden">
      {/* ambient: the album art itself, blurred and dimmed, refracts behind the page */}
      {media.thumbnailDataUrl && (
        <img
          src={media.thumbnailDataUrl}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-[0.42] blur-[90px] scale-[1.35] saturate-[1.25]"
        />
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(120% 90% at 30% 45%, rgba(7,7,9,0.25) 0%, rgba(7,7,9,0.72) 60%, rgba(7,7,9,0.94) 100%)',
        }}
      />

      <div
        className={`relative h-full flex items-center ${
          hasSynced ? 'justify-between pl-[9rem] pr-[7rem]' : 'justify-center'
        } gap-[6rem]`}
      >
        {/* left: art + title + transport */}
        <div className="sb-rise flex flex-col w-[27rem] shrink-0" data-active={active}>
          <div className="relative w-[27rem] h-[27rem] rounded-[2rem] overflow-hidden bg-zinc-900 ring-1 ring-inset ring-white/[0.08] shadow-[0_3rem_6rem_-2rem_rgba(0,0,0,0.9)]">
            {media.thumbnailDataUrl ? (
              <img src={media.thumbnailDataUrl} alt={media.album || media.title} className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full flex items-center justify-center">
                <Disc3 className="w-[6rem] h-[6rem] text-zinc-700" strokeWidth={1} />
              </div>
            )}
          </div>

          <div className="mt-8 min-w-0">
            <div className="font-display text-[2.6rem] leading-[1.08] text-zinc-50 font-[420] truncate">{media.title}</div>
            <div className="mt-1.5 text-[1.3rem] text-zinc-400 truncate">
              {media.artist || media.sourceApp}
              {media.album ? <span className="text-zinc-600"> · {media.album}</span> : null}
            </div>
          </div>

          <div className="mt-6">
            <div className="h-[0.3rem] w-full rounded-full bg-white/[0.12] overflow-hidden">
              <div
                className="h-full w-full rounded-full bg-orange-400 sb-bar"
                style={{ transform: `scaleX(${pct})` }}
              />
            </div>
            <div className="mt-2 flex justify-between text-[0.95rem] text-zinc-500 font-mono-num">
              <span>{mmss(pos)}</span>
              <span>{media.durationSec > 0 ? mmss(media.durationSec) : ''}</span>
            </div>
          </div>

          <div className="mt-3 flex items-center justify-center gap-6">
            <TransportButton label="Previous" onClick={() => onMedia('prev')}>
              <SkipBack className="w-6 h-6 fill-current" strokeWidth={1.5} />
            </TransportButton>
            <button
              type="button"
              aria-label={playing ? 'Pause' : 'Play'}
              onClick={() => onMedia('play_pause')}
              className="w-[4.5rem] h-[4.5rem] rounded-full bg-zinc-100 hover:bg-white text-zinc-950 flex items-center justify-center shadow-[0_1rem_2rem_-1rem_rgba(0,0,0,0.8)] active:scale-95 transition-[transform,background-color] duration-200"
            >
              {playing ? <Pause className="w-7 h-7 fill-current" /> : <Play className="w-7 h-7 fill-current ml-1" />}
            </button>
            <TransportButton label="Next" onClick={() => onMedia('next')}>
              <SkipForward className="w-6 h-6 fill-current" strokeWidth={1.5} />
            </TransportButton>
          </div>
        </div>

        {/* right: karaoke lyrics */}
        {hasSynced ? (
          <Lyrics key={snap.lyrics.trackKey} lines={lines.map((l) => l.text)} activeIndex={snap.lyrics.activeLineIndex} active={active} />
        ) : snap.lyrics.activeLineText ? (
          <div className="absolute bottom-[4.5rem] left-1/2 -translate-x-1/2 text-[1.4rem] text-orange-200/90 max-w-[50rem] truncate">
            {snap.lyrics.activeLineText}
          </div>
        ) : null}
      </div>
    </div>
  );
};

const TransportButton: React.FC<{ label: string; onClick: () => void; children: React.ReactNode }> = ({
  label,
  onClick,
  children,
}) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    onClick={onClick}
    className="w-[3.5rem] h-[3.5rem] rounded-full text-zinc-300 hover:text-zinc-50 hover:bg-white/[0.08] flex items-center justify-center active:scale-95 transition-[transform,background-color,color] duration-200"
  >
    {children}
  </button>
);

/**
 * Karaoke column: every line lives in one track that glides so the current line
 * sits on the focal row. Current = bright & large, neighbours = dim, far = faint.
 */
const Lyrics: React.FC<{ lines: string[]; activeIndex: number; active: boolean }> = ({ lines, activeIndex, active }) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState(0);
  const idx = Math.max(0, activeIndex);

  useEffect(() => {
    const measure = () => {
      const track = trackRef.current;
      const el = track?.children[idx] as HTMLElement | undefined;
      if (!track || !el) return;
      // focal row ~42% down the column
      const focal = (track.parentElement?.clientHeight ?? 0) * 0.42;
      setOffset(focal - el.offsetTop - el.offsetHeight / 2);
    };
    measure();
    let alive = true;
    void document.fonts?.ready.then(() => alive && measure());
    window.addEventListener('resize', measure);
    return () => {
      alive = false;
      window.removeEventListener('resize', measure);
    };
  }, [idx, lines.length]);

  return (
    <div className="sb-rise relative flex-1 h-full min-w-0 sb-fade-mask overflow-hidden" data-active={active}>
      <div ref={trackRef} className="sb-lyrics-track absolute left-0 right-0 top-0" style={{ transform: `translateY(${offset}px)` }}>
        {lines.map((text, i) => {
          const d = i - idx;
          const current = d === 0 && activeIndex >= 0;
          const near = Math.abs(d) === 1;
          return (
            <div
              key={i}
              className={`sb-lyric font-display py-[0.9rem] leading-[1.18] ${
                current ? 'text-zinc-50' : near ? 'text-zinc-400' : 'text-zinc-500'
              }`}
              style={{
                fontSize: '3.1rem',
                fontWeight: current ? 520 : 420,
                transform: `scale(${current ? 1 : 0.8})`,
                opacity: current ? 1 : near ? 0.55 : Math.max(0.1, 0.32 - (Math.abs(d) - 2) * 0.08),
              }}
            >
              {text || ' · · ·'}
            </div>
          );
        })}
      </div>
    </div>
  );
};

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { HubSnapshot, NotificationItem } from '../../shared/types';
import { DEFAULT_APPEARANCE } from '../../shared/types';
import type { FaceMood } from '../notch/activity';
import { isMusicMood } from '../../shared/musicGenre';
import { useAppearance } from '../shared/appearance';
import { BubobAvatar, type CompanionMood } from './BubobAvatar';
import { BubobPill } from '../standby/BubobPill';
import { ActionButtons, NotificationPeek, PageDots, StatusCluster } from '../standby/Chrome';
import { ClockPage } from '../standby/ClockPage';
import { DayPage } from '../standby/DayPage';
import { FocusPage } from '../standby/FocusPage';
import { MusicPage } from '../standby/MusicPage';
import { PhotosPage } from '../standby/PhotosPage';
import { isNightHour, standbyMood, type StandbyPageId } from '../standby/helpers';
import { useChromeAwake, useNow, usePixelShift, useRemScale } from '../standby/hooks';
import '../standby/standby.css';

export type { StandbyPageId } from '../standby/helpers';

/** Knobs for static previews (`#standby-gallery`). Live standby never sets these. */
export interface StandbyPreviewOptions {
  page?: StandbyPageId;
  /** Freeze the clock at this time. */
  now?: Date;
  /** Force night mode on / off regardless of the hour. */
  night?: boolean;
  /** Force the chrome awake (visible) or asleep. */
  chromeAwake?: boolean;
  /** Show this notification peek permanently. */
  peek?: NotificationItem | null;
  /** Render as a sized frame: no window listeners, timers or auto-rotate. */
  frame?: boolean;
}

interface StandbyLockScreenAppProps {
  /** Render from this snapshot and skip IPC entirely. */
  preview?: HubSnapshot;
  previewOptions?: StandbyPreviewOptions;
}

const AUTO_ROTATE_MS = 25_000;
const INTERACTION_PAUSE_MS = 60_000;

/**
 * Bubob Standby — full-screen ambient display (`#standby`, Ctrl+Alt+L or from the phone).
 * Pages: Clock, Music, Today, Photos, Focus. Arrow keys, dots, wheel or swipe to move;
 * gently auto-rotates when nobody is around. Esc / Dismiss closes, Lock Windows locks the OS.
 */
export const StandbyLockScreenApp: React.FC<StandbyLockScreenAppProps> = ({ preview, previewOptions }) => {
  const [live, setLive] = useState<HubSnapshot | null>(null);
  const snap = preview ?? live;
  const opts = previewOptions ?? {};
  const isFrame = Boolean(opts.frame);
  const interactive = !isFrame;

  useEffect(() => {
    if (preview || !window.bubob) return;
    void window.bubob.getSnapshot().then(setLive);
    return window.bubob.onSnapshot(setLive);
  }, [preview]);

  useAppearance(snap?.appearance);
  useRemScale(interactive);

  const appearance = snap?.appearance ?? DEFAULT_APPEARANCE;
  const now = useNow(opts.now);
  const night = opts.night ?? (appearance.standbyNightDim && isNightHour(now));
  const shift = usePixelShift(interactive && appearance.standbyPixelShift);
  const [awakeLive] = useChromeAwake(interactive);
  const awake = opts.chromeAwake ?? awakeLive;

  const hasPhotos = (snap?.widgets.photos.length ?? 0) > 0;
  const pages = useMemo<StandbyPageId[]>(
    () => ['clock', 'music', 'day', ...(hasPhotos ? (['photos'] as const) : []), 'focus'],
    [hasPhotos],
  );
  const [pageId, setPageId] = useState<StandbyPageId>(opts.page ?? 'clock');
  const index = Math.max(0, pages.indexOf(pageId));
  const lastInteraction = useRef(0);

  const goTo = useCallback(
    (i: number, fromUser = true) => {
      const n = pages.length;
      setPageId(pages[((i % n) + n) % n]);
      if (fromUser) lastInteraction.current = Date.now();
    },
    [pages],
  );
  const go = useCallback((delta: number) => goTo(index + delta), [goTo, index]);

  const dismiss = useCallback(() => {
    if (!preview) void window.bubob?.setStandbyMode(false);
  }, [preview]);
  const lockOs = useCallback(() => {
    if (!preview) void window.bubob?.lockWindowsOs();
  }, [preview]);
  const media = useCallback(
    (action: 'play_pause' | 'next' | 'prev') => {
      lastInteraction.current = Date.now();
      if (!preview) void window.bubob?.mediaControl(action);
    },
    [preview],
  );
  const pomodoro = useCallback(() => {
    lastInteraction.current = Date.now();
    if (!preview) void window.bubob?.pomodoroAction('toggle');
  }, [preview]);

  // Keyboard: arrows move, Esc dismisses.
  useEffect(() => {
    if (!interactive) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismiss();
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [interactive, dismiss, go]);

  // Gentle auto-rotate while nobody is around (never at night, skips an empty music page).
  const musicActive = Boolean(snap?.media.active);
  useEffect(() => {
    if (!interactive || night || awake) return;
    const id = window.setInterval(() => {
      if (Date.now() - lastInteraction.current < INTERACTION_PAUSE_MS) return;
      let next = (index + 1) % pages.length;
      if (pages[next] === 'music' && !musicActive) next = (next + 1) % pages.length;
      goTo(next, false);
    }, AUTO_ROTATE_MS);
    return () => window.clearInterval(id);
  }, [interactive, night, awake, index, pages, musicActive, goTo]);

  // Mouse wheel / trackpad
  const wheel = useRef({ acc: 0, lockUntil: 0, last: 0 });
  const onWheel = (e: React.WheelEvent) => {
    if (!interactive) return;
    const w = wheel.current;
    const t = Date.now();
    if (t < w.lockUntil) return;
    if (t - w.last > 250) w.acc = 0;
    w.last = t;
    w.acc += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(w.acc) > 60) {
      go(w.acc > 0 ? 1 : -1);
      w.acc = 0;
      w.lockUntil = t + 750;
    }
  };

  // Swipe / drag (mouse or touch). Clicks still work: dragging starts after 10px.
  const rootRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; id: number; on: boolean } | null>(null);
  const [dragPx, setDragPx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const swallowClick = useRef(false);

  const onPointerDown = (e: React.PointerEvent) => {
    if (!interactive || e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId, on: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (!d.on) {
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(e.clientY - d.y)) return;
      d.on = true;
      setDragging(true);
      rootRef.current?.setPointerCapture(d.id);
    }
    setDragPx(dx);
  };
  const endDrag = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.on) return;
    const dx = e.clientX - d.x;
    const width = rootRef.current?.clientWidth ?? window.innerWidth;
    if (dx < -width * 0.12) go(1);
    else if (dx > width * 0.12) go(-1);
    swallowClick.current = true;
    window.setTimeout(() => (swallowClick.current = false), 0);
    setDragging(false);
    setDragPx(0);
  };

  // Bubob's mood
  const [poke, setPoke] = useState<FaceMood | null>(null);
  const pokeTimer = useRef(0);
  const onPoke = useCallback(() => {
    setPoke('wink');
    window.clearTimeout(pokeTimer.current);
    pokeTimer.current = window.setTimeout(() => setPoke(null), 1600);
  }, []);
  useEffect(() => () => window.clearTimeout(pokeTimer.current), []);

  if (!snap) return <div className="sb-root w-screen h-screen" />;

  const current = pages[index];
  const mood = standbyMood(snap, night, poke, current);
  const bobbing = isMusicMood(mood);
  const speaking = snap.voiceIntercom.active ? Math.max(0.25, snap.voiceIntercom.level) : 0;

  const heroFace = snap.useMascot ? (
    <BubobPill
      variant="hero"
      faceRem={9.5}
      mood={mood}
      bobbing={bobbing}
      eyeStyle={appearance.eyeStyle}
      speakingLevel={speaking}
      track={interactive}
      onPoke={onPoke}
    />
  ) : (
    <BubobAvatar
      mood={toCompanion(mood)}
      size={96}
      active={mood === 'focused' || bobbing}
      playingMusic={bobbing}
      useMascot={false}
      customLogoUrl={snap.brand.customLogoUrl}
      onPoke={onPoke}
    />
  );

  const n = pages.length;
  const page = (id: StandbyPageId, i: number) => {
    const active = i === index;
    switch (id) {
      case 'clock':
        return <ClockPage snap={snap} now={now} style={appearance.standbyClock} night={night} active={active} face={heroFace} />;
      case 'music':
        return <MusicPage snap={snap} now={now} active={active} onMedia={media} />;
      case 'day':
        return <DayPage snap={snap} now={now} night={night} active={active} />;
      case 'photos':
        return <PhotosPage photos={snap.widgets.photos} now={now} active={active} still={isFrame} />;
      case 'focus':
        return <FocusPage snap={snap} now={now} active={active} onPomodoro={pomodoro} />;
    }
  };

  return (
    <div
      ref={rootRef}
      className={`sb-root relative overflow-hidden select-none touch-pan-y ${isFrame ? 'w-full h-full' : 'w-screen h-screen'} ${
        awake ? '' : 'cursor-none'
      }`}
      onWheel={onWheel}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onClickCapture={(e) => {
        if (swallowClick.current) {
          e.stopPropagation();
          e.preventDefault();
        }
      }}
    >
      <div
        className="sb-stage absolute inset-0"
        data-night={night}
        style={{ transform: `translate3d(${shift.x}px, ${shift.y}px, 0)` }}
      >
        {/* quiet ambient light from above */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-2"
          style={{
            background:
              'radial-gradient(90% 70% at 50% 0%, rgba(255,255,255,0.045) 0%, rgba(255,255,255,0) 60%), #070709',
          }}
        />

        {/* pages (oversized by 8px so pixel-shift never reveals an edge) */}
        <div className="absolute -inset-2">
          {pages.map((id, i) => {
            let d = i - index;
            if (d > n / 2) d -= n;
            if (d < -n / 2) d += n;
            const far = Math.abs(d) > 1;
            return (
              <section
                key={id}
                className="sb-page absolute inset-0"
                data-far={far}
                data-dragging={dragging}
                aria-hidden={d !== 0}
                aria-label={id}
                inert={d !== 0}
                style={{
                  transform: `translate3d(calc(${d * 100}% + ${dragPx}px), 0, 0)`,
                  opacity: d === 0 ? 1 : dragging ? 0.85 : 0.35,
                }}
              >
                <div className="absolute inset-2">{page(id, i)}</div>
              </section>
            );
          })}
        </div>

        {/* Bubob hangs from the top edge on every page except the clock */}
        {snap.useMascot && (
          <div className="sb-notch absolute left-1/2 top-[-0.75rem] z-30" data-shown={current !== 'clock'}>
            <BubobPill
              variant="notch"
              faceRem={3.6}
              mood={mood}
              bobbing={bobbing}
              eyeStyle={appearance.eyeStyle}
              speakingLevel={speaking}
              track={interactive && current !== 'clock'}
              onPoke={onPoke}
            />
          </div>
        )}

        <NotificationPeek notifications={snap.notifications} demo={opts.peek} />

        {/* chrome: status, actions, page dots — fades away when the mouse rests */}
        <header
          className="sb-chrome sb-chrome-top absolute top-0 inset-x-0 z-20 flex items-center justify-between px-[2.75rem] pt-[2rem] pointer-events-none"
          data-awake={awake}
        >
          <div className="pointer-events-auto">
            <StatusCluster snap={snap} />
          </div>
          <div className="pointer-events-auto">
            <ActionButtons onLock={lockOs} onDismiss={dismiss} />
          </div>
        </header>
        <footer
          className="sb-chrome sb-chrome-bottom absolute bottom-[1.75rem] left-1/2 -translate-x-1/2 z-20"
          data-awake={awake}
        >
          <PageDots pages={pages} current={index} onSelect={(i) => goTo(i)} />
        </footer>
      </div>
    </div>
  );
};

function toCompanion(m: FaceMood): CompanionMood {
  switch (m) {
    case 'focused':
    case 'wink':
    case 'in_love':
    case 'dizzy':
    case 'curious':
    case 'happy':
      return m;
    case 'alert':
      return 'curious';
    default:
      return 'happy';
  }
}

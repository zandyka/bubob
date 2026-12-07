import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  Bell,
  Bot,
  Camera,
  Check,
  ChevronUp,
  Coffee,
  ClipboardList,
  House,
  Inbox,
  MessageSquare,
  Mic,
  MicOff,
  Monitor,
  Settings,
  Video,
} from 'lucide-react';
import type {
  AgentRun,
  HubSnapshot,
  HudEvent,
  LiveAgentSession,
  NotificationItem,
  ScreenChatMessage,
  SyncedScreenshotItem,
  TransferFileItem,
} from '../shared/types';
import { AskScreenPanel } from './components/AskScreenPanel';
import { BrandLogo } from './components/BrandLogo';
import { moodForActivity, resolveActivity, type FaceMood } from './notch/activity';
import { isMusicMood } from '../shared/musicGenre';
import { NotchAI } from './notch/NotchAI';
import { NotchFace } from './notch/NotchFace';
import { HudView, NotchClip, NotchHome, NotchShelf, useActivityEars } from './notch/NotchViews';
import { NOTCH_SCALE, useAppearance } from './shared/appearance';
import { FALLBACK_SNAPSHOT, subscribeSnapshot } from './shared/fallbackSnapshot';
import { playApprovalPing, playCompletionChime } from './utils/sound';

export type NotchTab = 'home' | 'ai' | 'shelf' | 'clip' | 'ask';
type Mode = 'hidden' | 'sleep' | 'idle' | 'activity' | 'hud' | 'banner' | 'expanded' | 'game';

/** Static render for the design gallery (`--gallery`): no IPC, no timers. */
export interface NotchPreview {
  snapshot: HubSnapshot;
  expanded?: boolean;
  tab?: NotchTab;
  hud?: HudEvent;
  banner?: Banner;
  sleeping?: boolean;
  hovered?: boolean;
}

export type Banner =
  | { kind: 'notif'; notif: NotificationItem }
  | { kind: 'agent'; session: LiveAgentSession }
  | { kind: 'file'; file: TransferFileItem }
  | { kind: 'shot'; shot: SyncedScreenshotItem };

const SPRING = 'cubic-bezier(0.22, 1, 0.36, 1)';
const HUD_MS = 1700;
const SLEEP_AFTER_MS = 4000;
const COLLAPSE_GRACE_MS = 380;

const COMPACT: Record<Exclude<Mode, 'banner' | 'expanded'>, { w: number; h: number }> = {
  hidden: { w: 120, h: 6 },
  sleep: { w: 132, h: 22 },
  idle: { w: 184, h: 32 },
  activity: { w: 296, h: 34 },
  hud: { w: 300, h: 34 },
  game: { w: 340, h: 26 },
};

export default function App({ preview }: { preview?: NotchPreview } = {}) {
  const [liveSnapshot, setSnapshot] = useState<HubSnapshot>(preview?.snapshot ?? FALLBACK_SNAPSHOT);
  const snapshot = preview?.snapshot ?? liveSnapshot;
  const [expanded, setExpanded] = useState(preview?.expanded ?? false);
  const [pinnedOpen, setPinnedOpen] = useState(false);
  const [tab, setTab] = useState<NotchTab>(preview?.tab ?? 'home');
  const [hovered, setHovered] = useState(preview?.hovered ?? false);
  const [sleeping, setSleeping] = useState(preview?.sleeping ?? false);
  const [dragOver, setDragOver] = useState(false);
  const [hud, setHud] = useState<HudEvent | null>(preview?.hud ?? null);
  const [banner, setBanner] = useState<Banner | null>(preview?.banner ?? null);
  const [pokeMood, setPokeMood] = useState<FaceMood | null>(null);
  const [chatMessages, setChatMessages] = useState<ScreenChatMessage[]>([]);
  const [contentH, setContentH] = useState(0);
  const [liveRuns, setLiveRuns] = useState<AgentRun[] | null>(null);
  const [anticLook, setAnticLook] = useState<{ x: number; y: number } | null>(null);

  // Screen recording (MediaRecorder lives here; Control Center toggles it through main)
  const [isRecording, setIsRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordingStreamRef = useRef<MediaStream | null>(null);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const hoveredRef = useRef(preview?.hovered ?? false);
  const hitRectShrinkTimerRef = useRef<number | null>(null);
  const prevHitAreaRef = useRef(0);
  const hoverHandlersRef = useRef({ enter: () => {}, leave: () => {} });
  const dwellTimerRef = useRef<number | null>(null);
  const collapseTimerRef = useRef<number | null>(null);
  const ignoreMouseTimerRef = useRef<number | null>(null);
  const sleepTimerRef = useRef<number | null>(null);
  const hudTimerRef = useRef<number | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const moodTimerRef = useRef<number | null>(null);
  const pokeTimesRef = useRef<number[]>([]);
  const prevApprovalCountRef = useRef(0);
  const soundRef = useRef(true);
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;

  useEffect(() => {
    soundRef.current = snapshot.completionSound;
  }, [snapshot.completionSound]);

  const flashMood = useCallback((mood: FaceMood, ms = 2400) => {
    setPokeMood(mood);
    if (moodTimerRef.current) window.clearTimeout(moodTimerRef.current);
    moodTimerRef.current = window.setTimeout(() => setPokeMood(null), ms);
  }, []);

  const showBanner = useCallback((b: Banner, ms: number) => {
    setBanner(b);
    setSleeping(false);
    if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = window.setTimeout(() => setBanner(null), ms);
  }, []);

  const openTab = useCallback((next: NotchTab, pin = true) => {
    setTab(next);
    setExpanded(true);
    setSleeping(false);
    if (pin) setPinnedOpen(true);
  }, []);

  const collapse = useCallback(() => {
    setExpanded(false);
    setPinnedOpen(false);
    setTab('home');
  }, []);

  /* ── IPC wiring ── */
  useEffect(() => {
    if (preview) return;
    const unsubs: Array<() => void> = [subscribeSnapshot(setSnapshot)];
    const api = window.bubob;
    if (!api) return () => unsubs.forEach((u) => u());

    unsubs.push(
      api.onIncomingFile((file) => {
        showBanner({ kind: 'file', file }, 5500);
        flashMood('happy', 3000);
      }),
      api.onAgentCompleted((session) => {
        showBanner({ kind: 'agent', session }, 6500);
        flashMood('happy', 4200);
        if (soundRef.current) playCompletionChime();
      }),
      api.onNotificationAlert((notif) => {
        showBanner({ kind: 'notif', notif }, 6000);
        if (notif.source === 'reminder' && soundRef.current) playApprovalPing();
      }),
      api.onIncomingScreenshot((shot) => {
        showBanner({ kind: 'shot', shot }, 6500);
        flashMood('happy', 3000);
      }),
      api.onOpenAskScreen(() => openTab('ask')),
      api.onHud((event) => {
        setHud(event);
        setSleeping(false);
        if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
        hudTimerRef.current = window.setTimeout(() => setHud(null), HUD_MS);
      }),
      api.onRecordingCommand((cmd) => {
        if (cmd === 'start') void startRecording();
        else stopRecording();
      }),
      api.onAgentRuns((runs) => setLiveRuns(runs)),
      api.onNotchHover?.((isHover) => {
        if (isHover) hoverHandlersRef.current.enter();
        else hoverHandlersRef.current.leave();
      }) ?? (() => {}),
      api.onCursorGaze?.((gaze) => {
        const root = rootRef.current;
        if (!root) return;
        root.style.setProperty('--bubob-gaze-x', `${(gaze.x * 3).toFixed(2)}px`);
        root.style.setProperty('--bubob-gaze-y', `${(gaze.y * 1.6).toFixed(2)}px`);
      }) ?? (() => {}),
    );
    return () => unsubs.forEach((u) => u());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // New approval → wake up, ping, look curious
  useEffect(() => {
    const count = snapshot.pendingApprovals.length;
    if (count > prevApprovalCountRef.current) {
      setSleeping(false);
      flashMood('curious', 3000);
      if (soundRef.current) playApprovalPing();
    }
    prevApprovalCountRef.current = count;
  }, [snapshot.pendingApprovals.length, flashMood]);

  /* ── Derived state ── */
  const activity = resolveActivity(snapshot);
  const modules = snapshot.notchModules;
  const appearance = snapshot.appearance;
  useAppearance(preview ? undefined : appearance);
  const runs = liveRuns ?? snapshot.agentRuns;
  const runningAgent = runs.some((r) => r.status === 'running');
  const showGameStrip =
    !expanded && !hovered && snapshot.gameStripEnabled && snapshot.systemQuick.isFullscreen;

  const mode: Mode = showGameStrip
    ? 'game'
    : expanded
      ? 'expanded'
      : activity.kind === 'approval'
        ? 'banner'
        : hud
          ? 'hud'
          : banner
            ? 'banner'
            : activity.kind !== 'none'
              ? 'activity'
              : sleeping
                ? snapshot.hiddenUntilHover
                  ? 'hidden'
                  : 'sleep'
                : 'idle';

  // Fall asleep (retract) when nothing is happening
  useEffect(() => {
    if (sleepTimerRef.current) window.clearTimeout(sleepTimerRef.current);
    const canSleep = !preview && snapshot.autoRetract && mode === 'idle' && !hovered && !dragOver;
    if (!canSleep) return;
    sleepTimerRef.current = window.setTimeout(() => setSleeping(true), SLEEP_AFTER_MS);
    return () => {
      if (sleepTimerRef.current) window.clearTimeout(sleepTimerRef.current);
    };
  }, [snapshot.autoRetract, mode, hovered, dragOver]);

  // Personality: when nothing is happening, Bubob occasionally does a little something.
  useEffect(() => {
    if (preview || !appearance.personality || mode !== 'idle' || hovered) return;
    let alive = true;
    let timer = 0;
    const antics: Array<() => void> = [
      () => {
        // look around: left, right, back
        setAnticLook({ x: -1, y: 0.2 });
        window.setTimeout(() => alive && setAnticLook({ x: 1, y: 0.2 }), 700);
        window.setTimeout(() => alive && setAnticLook(null), 1500);
      },
      () => flashMood('sleepy', 1300), // tiny yawn
      () => flashMood('wink', 900),
      () => flashMood('happy', 1400),
      () => {
        setAnticLook({ x: 0, y: -1 }); // glance up at the bezel
        window.setTimeout(() => alive && setAnticLook(null), 1100);
      },
    ];
    const schedule = () => {
      timer = window.setTimeout(() => {
        if (!alive) return;
        antics[Math.floor(Math.random() * antics.length)]();
        schedule();
      }, 16_000 + Math.random() * 30_000);
    };
    schedule();
    return () => {
      alive = false;
      window.clearTimeout(timer);
      setAnticLook(null);
    };
  }, [preview, appearance.personality, mode, hovered, flashMood]);

  // Reset DOM gaze variables whenever eye tracking pauses (zero React re-renders on mouse move!)
  const shouldTrackEyes =
    !preview &&
    modules.eyesFollowCursor &&
    snapshot.useMascot &&
    mode !== 'hidden' &&
    mode !== 'sleep' &&
    mode !== 'game' &&
    mode !== 'expanded';

  useEffect(() => {
    if (!shouldTrackEyes && rootRef.current) {
      rootRef.current.style.setProperty('--bubob-gaze-x', '0px');
      rootRef.current.style.setProperty('--bubob-gaze-y', '0px');
    }
  }, [shouldTrackEyes]);

  // Measure content so height morphs to the real size without <2px jitter flicker
  useLayoutEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const measure = () => {
      const next = Math.ceil(el.scrollHeight);
      setContentH((prev) => (Math.abs(prev - next) >= 2 ? next : prev));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [mode, tab]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && expanded) collapse();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expanded, collapse]);

  /* ── Recording ── */
  const reportRecording = (active: boolean) =>
    window.bubob?.reportRecordingState({ active, startedAt: active ? Date.now() : null });

  async function startRecording() {
    if (mediaRecorderRef.current?.state === 'recording' || !window.bubob) return;
    try {
      const sourceId = await window.bubob.getScreenCaptureSourceId();
      if (!sourceId) return;
      const video = {
        mandatory: {
          chromeMediaSource: 'desktop',
          chromeMediaSourceId: sourceId,
          maxWidth: 1920,
          maxHeight: 1080,
          maxFrameRate: 30,
        },
      } as unknown as MediaTrackConstraints;
      const audio = { mandatory: { chromeMediaSource: 'desktop' } } as unknown as MediaTrackConstraints;
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio, video });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video });
      }
      recordingStreamRef.current = stream;
      recordedChunksRef.current = [];
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : 'video/webm';
      const rec = new MediaRecorder(stream, { mimeType: mime });
      mediaRecorderRef.current = rec;
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        const blob = new Blob(recordedChunksRef.current, { type: 'video/webm' });
        await window.bubob?.saveRecordingBuffer(await blob.arrayBuffer(), 'webm');
        recordingStreamRef.current?.getTracks().forEach((t) => t.stop());
        recordingStreamRef.current = null;
        setIsRecording(false);
        reportRecording(false);
      };
      rec.start(1000);
      setIsRecording(true);
      reportRecording(true);
    } catch {
      setIsRecording(false);
      reportRecording(false);
    }
  }

  function stopRecording() {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  }

  /* ── Pointer & drag ── */
  const clearTimers = () => {
    if (dwellTimerRef.current) window.clearTimeout(dwellTimerRef.current);
    if (collapseTimerRef.current) window.clearTimeout(collapseTimerRef.current);
    if (ignoreMouseTimerRef.current) window.clearTimeout(ignoreMouseTimerRef.current);
    dwellTimerRef.current = null;
    collapseTimerRef.current = null;
    ignoreMouseTimerRef.current = null;
  };

  const handleMouseEnter = () => {
    if (preview) return;
    const alreadyHovered = hoveredRef.current;
    hoveredRef.current = true;
    if (collapseTimerRef.current) {
      window.clearTimeout(collapseTimerRef.current);
      collapseTimerRef.current = null;
    }
    if (ignoreMouseTimerRef.current) {
      window.clearTimeout(ignoreMouseTimerRef.current);
      ignoreMouseTimerRef.current = null;
    }
    window.bubob?.setIgnoreMouseEvents(false);
    if (!alreadyHovered) {
      setHovered(true);
      setSleeping(false);
      if (!expanded && modules.hoverToExpand && activity.kind !== 'approval') {
        if (dwellTimerRef.current) window.clearTimeout(dwellTimerRef.current);
        const dwell = Math.max(120, (snapshot.dwellHoverMs ?? 160) + 140);
        dwellTimerRef.current = window.setTimeout(() => {
          setTab('home');
          setExpanded(true);
        }, dwell);
      }
    }
  };

  const handleMouseLeave = () => {
    if (preview) return;
    if (!hoveredRef.current && !expanded) return;
    hoveredRef.current = false;
    clearTimers();
    setHovered(false);
    if (expanded && !pinnedOpen && tab !== 'ask') {
      collapseTimerRef.current = window.setTimeout(collapse, COLLAPSE_GRACE_MS);
    }
    ignoreMouseTimerRef.current = window.setTimeout(() => {
      window.bubob?.setIgnoreMouseEvents(true);
    }, 65);
  };

  hoverHandlersRef.current = { enter: handleMouseEnter, leave: handleMouseLeave };

  const handleShellClick = () => {
    // Expanded content and banners own their own buttons; a click elsewhere opens the card.
    if (mode === 'expanded' || mode === 'banner') return;
    clearTimers();
    openTab('home');
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!dragOver) {
      setDragOver(true);
      setSleeping(false);
      if (modules.shelf) openTab('shelf', false);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOver(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
    const api = window.bubob;
    if (!api) return;
    const paths = Array.from(e.dataTransfer.files)
      .map((f) => {
        try {
          return api.getPathForFile(f);
        } catch {
          return '';
        }
      })
      .filter(Boolean);
    if (paths.length > 0) {
      await api.shareFilePaths(paths);
      flashMood('happy', 2000);
      openTab('shelf', false);
    }
  };

  const handlePoke = (e: React.MouseEvent) => {
    e.stopPropagation();
    const now = Date.now();
    pokeTimesRef.current = [...pokeTimesRef.current.filter((t) => now - t < 2500), now];
    const n = pokeTimesRef.current.length;
    if (n >= 5) {
      pokeTimesRef.current = [];
      flashMood('dizzy', 3200);
    } else if (n === 3) {
      flashMood('in_love', 2000);
    } else {
      flashMood('wink', 1300);
    }
  };

  /* ── Ask Bubob ── */
  const handleAsk = async (question: string, includeScreen: boolean) => {
    setChatMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', text: question, withScreen: includeScreen, timestamp: Date.now() },
    ]);
    flashMood('curious', 4000);
    try {
      const res = await window.bubob?.askScreen(question, includeScreen);
      if (res) {
        setChatMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: res.answer,
            withScreen: includeScreen,
            timestamp: Date.now(),
            model: res.model,
          },
        ]);
        flashMood('happy', 2200);
      }
    } catch (err) {
      setChatMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          text: err instanceof Error ? err.message : String(err),
          withScreen: false,
          timestamp: Date.now(),
          model: 'error',
        },
      ]);
      flashMood('dizzy', 1800);
    }
  };

  /* ── Face ── */
  const isPlaying = snapshot.media.active && snapshot.media.status === 'playing';
  const baseMood = moodForActivity(activity, { hovered, sleeping: mode === 'sleep' });
  const mood: FaceMood = pokeMood ?? (mode === 'expanded' && tab === 'ask' ? 'curious' : baseMood);
  const speaking = snapshot.voiceIntercom.active ? Math.max(0.2, snapshot.voiceIntercom.level) : 0;

  const face = (width: number, poke = false) =>
    snapshot.useMascot ? (
      <NotchFace
        mood={mood}
        width={width}
        lookX={anticLook?.x ?? 0}
        lookY={anticLook?.y ?? 0}
        eyeStyle={appearance.eyeStyle}
        speakingLevel={speaking}
        bobbing={isPlaying && isMusicMood(mood)}
        onPoke={poke ? handlePoke : undefined}
      />
    ) : (
      <BrandLogo customLogoUrl={snapshot.brand.customLogoUrl} size={Math.round(width * 0.5)} active={activity.kind !== 'none'} />
    );

  const ears = useActivityEars({ activity, snapshot });

  /* ── Geometry ── */
  const isNotch = snapshot.islandShape === 'notch';
  const measured = mode === 'banner' || mode === 'expanded';
  const isApprovalBanner = mode === 'banner' && !banner && snapshot.pendingApprovals.length > 0;
  const width =
    mode === 'expanded'
      ? tab === 'home'
        ? 636
        : tab === 'ai'
          ? 560
          : 480
      : mode === 'banner'
        ? isApprovalBanner
          ? 488
          : 444
        : COMPACT[mode].w;
  const height = measured ? Math.max(contentH, 48) : COMPACT[mode as keyof typeof COMPACT].h;
  const radius = mode === 'expanded' ? 28 : mode === 'banner' ? 22 : Math.min(height / 2, 17);
  const borderRadius = isNotch ? `0 0 ${radius}px ${radius}px` : `${radius}px`;
  const showEars = isNotch && mode !== 'hidden' && mode !== 'game';
  const earSize = mode === 'expanded' || mode === 'banner' ? 14 : 10;
  const alertRing =
    activity.kind === 'approval' || dragOver
      ? 'notch-ring-accent'
      : snapshot.voiceIntercom.active || isRecording
        ? 'notch-ring-danger'
        : '';

  const glass = `notch-${snapshot.glassPreset}`;
  const scale = NOTCH_SCALE[appearance.notchScale] ?? 1;
  const topOffset = isNotch ? 0 : 8;
  const hitInteractive = mode !== 'game';

  // Report tight notch bounds to main process so click-through runs WITHOUT `{ forward: true }` (`WH_MOUSE_LL`).
  useEffect(() => {
    if (preview || !window.bubob?.setNotchHitRect) return;
    const rect = {
      width,
      height,
      topOffset,
      scale,
      interactive: hitInteractive,
      trackEyes: shouldTrackEyes,
    };
    const nextArea = width * height;
    const prevArea = prevHitAreaRef.current;
    prevHitAreaRef.current = nextArea;

    if (hitRectShrinkTimerRef.current) {
      window.clearTimeout(hitRectShrinkTimerRef.current);
      hitRectShrinkTimerRef.current = null;
    }

    if (!hitInteractive || nextArea >= prevArea) {
      window.bubob.setNotchHitRect(rect);
    } else {
      // Wait for the 280ms CSS collapse spring to settle before shrinking the hit box
      hitRectShrinkTimerRef.current = window.setTimeout(() => {
        hitRectShrinkTimerRef.current = null;
        window.bubob?.setNotchHitRect(rect);
      }, 310);
    }
  }, [preview, width, height, topOffset, scale, hitInteractive, shouldTrackEyes]);

  useEffect(() => () => {
    if (hitRectShrinkTimerRef.current) window.clearTimeout(hitRectShrinkTimerRef.current);
  }, []);

  return (
    <div
      ref={rootRef}
      className="w-full h-full flex justify-center items-start pointer-events-none select-none"
      style={scale !== 1 ? { zoom: scale } : undefined}
    >
      <div
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={(e) => void handleDrop(e)}
        className={`pointer-events-auto flex items-start ${isNotch ? '' : 'pt-2'} ${
          mode === 'hidden' ? 'opacity-25 hover:opacity-100 transition-opacity duration-300' : ''
        }`}
      >
        {showEars && <Ear side="left" size={earSize} preset={snapshot.glassPreset} />}

        <div
          onClick={handleShellClick}
          className={`notch-shell ${glass} ${alertRing} relative overflow-hidden ${mode === 'expanded' ? '' : 'cursor-pointer'}`}
          style={{
            width,
            height,
            borderRadius,
            transitionTimingFunction: SPRING,
          }}
        >
          {/* Theme glow inside the opened card: plain gradients, no GPU blur on the layered window */}
          {mode === 'expanded' && !(snapshot.albumTint && isPlaying) && (
            <div aria-hidden="true" className="notch-theme-glow pointer-events-none absolute inset-0" />
          )}
          {/* Lightweight ambient tint (no blur-3xl GPU filter on transparent Windows layered window) */}
          {snapshot.albumTint && isPlaying && mode === 'expanded' && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'radial-gradient(65% 80% at 75% 0%, rgba(249,115,22,0.11) 0%, rgba(16,185,129,0.06) 45%, transparent 75%)',
              }}
            />
          )}

          <div ref={contentRef} className="relative" style={{ width }}>
            {mode === 'game' && (
              <div className="h-[26px] px-3.5 flex items-center justify-between gap-3 text-[11px] font-mono-num text-zinc-300">
                <span className="text-orange-400 truncate max-w-[96px]">{snapshot.systemQuick.fullscreenApp || 'Game'}</span>
                <span>CPU {Math.round(snapshot.telemetry.cpuPercent)}%</span>
                <span>RAM {snapshot.telemetry.ramUsedGb.toFixed(1)}G</span>
                <span>{Math.round(snapshot.telemetry.netDownKbps)}K/s</span>
                {snapshot.telemetry.hasBattery && <span>{snapshot.telemetry.batteryPercent}%</span>}
              </div>
            )}

            {mode === 'hidden' && <div className="h-[6px]" />}

            {mode === 'sleep' && (
              <div className="h-[22px] flex items-center justify-center notch-content-in">{face(26)}</div>
            )}

            {mode === 'idle' && (
              <div className="h-[32px] flex items-center justify-center notch-content-in">{face(40)}</div>
            )}

            {mode === 'activity' && (
              <div className="h-[34px] px-3.5 grid grid-cols-[1fr_auto_1fr] items-center gap-2 notch-content-in">
                <div className="flex items-center justify-start min-w-0">{ears.left}</div>
                {face(34)}
                <div className="flex items-center justify-end min-w-0">{ears.right}</div>
              </div>
            )}

            {mode === 'hud' && hud && (
              <div className="h-[34px]">
                <HudView event={hud} />
              </div>
            )}

            {mode === 'banner' && (
              <BannerView
                snapshot={snapshot}
                banner={activity.kind === 'approval' ? null : banner}
                face={face(36)}
                onDismiss={() => setBanner(null)}
                onOpenShelf={() => {
                  setBanner(null);
                  openTab('shelf');
                }}
              />
            )}

            {mode === 'expanded' && (
              <div className="notch-content-in">
                <ExpandedHeader
                  tab={tab}
                  setTab={setTab}
                  face={tab === 'home' ? null : face(36, true)}
                  shelfCount={snapshot.files.length}
                  aiRunning={runningAgent}
                  modules={modules}
                  micMuted={snapshot.mic.muted}
                  isRecording={isRecording}
                  standbyActive={snapshot.standbyActive}
                  keepAwake={snapshot.keepAwakeUntil !== null}
                  onToggleRecording={() => (isRecording ? stopRecording() : void startRecording())}
                  onClose={collapse}
                />
                {dragOver ? (
                  <div className="mx-4 mb-4 h-[112px] rounded-2xl border border-dashed border-orange-400/70 bg-orange-500/[0.07] flex flex-col items-center justify-center gap-2">
                    <ArrowDownToLine className="w-5 h-5 text-orange-300 drop-bounce" strokeWidth={1.6} />
                    <span className="text-[12px] text-orange-100">Drop to keep on Bubob's shelf</span>
                  </div>
                ) : (
                  <div key={tab} className="panel-enter">
                    {tab === 'home' && (
                      <>
                        <NotchHome
                          snapshot={snapshot}
                          heroFace={face(48, true)}
                          onOpenAi={() => openTab('ai')}
                          onAsk={() => openTab('ask')}
                        />
                        {snapshot.customTiles.length > 0 && (
                          <div className="px-3.5 pb-3 -mt-1 flex flex-wrap gap-1.5">
                            {snapshot.customTiles.map((tile) => (
                              <span
                                key={tile.id}
                                className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full bg-white/[0.05] text-[11px]"
                              >
                                <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: tile.color || '#f97316' }} />
                                <span className="text-zinc-500">{tile.label}</span>
                                <span className="font-mono-num text-zinc-100">{tile.value}</span>
                              </span>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                    {tab === 'ai' && <NotchAI snapshot={snapshot} runs={runs} />}
                    {tab === 'shelf' && <NotchShelf snapshot={snapshot} />}
                    {tab === 'clip' && <NotchClip snapshot={snapshot} />}
                    {tab === 'ask' && (
                      <div className="px-4 pb-3 max-h-[440px] overflow-y-auto island-scroll">
                        <AskScreenPanel messages={chatMessages} onSend={handleAsk} onClear={() => setChatMessages([])} />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {showEars && <Ear side="right" size={earSize} preset={snapshot.glassPreset} />}
      </div>
    </div>
  );
}

/* ───────────────────────── Pieces ───────────────────────── */

function Ear({ side, size, preset }: { side: 'left' | 'right'; size: number; preset: HubSnapshot['glassPreset'] }) {
  const fill = preset === 'obsidian' ? '#000000' : preset === 'acrylic' ? '#131316' : '#0c0c0e';
  const d =
    side === 'left'
      ? `M0 0 H${size} V${size} A${size} ${size} 0 0 0 0 0 Z`
      : `M${size} 0 H0 V${size} A${size} ${size} 0 0 1 ${size} 0 Z`;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className={`notch-ear shrink-0 pointer-events-none ${side === 'left' ? '-mr-px' : '-ml-px'}`}
    >
      <path d={d} fill={fill} />
    </svg>
  );
}

function ExpandedHeader({
  tab,
  setTab,
  face,
  shelfCount,
  aiRunning,
  modules,
  micMuted,
  isRecording,
  standbyActive,
  keepAwake,
  onToggleRecording,
  onClose,
}: {
  tab: NotchTab;
  setTab: (t: NotchTab) => void;
  face: React.ReactNode | null;
  shelfCount: number;
  aiRunning: boolean;
  modules: HubSnapshot['notchModules'];
  micMuted: boolean;
  isRecording: boolean;
  standbyActive: boolean;
  keepAwake: boolean;
  onToggleRecording: () => void;
  onClose: () => void;
}) {
  const tabs: Array<{ id: NotchTab; title: string; icon: React.ReactNode; badge?: number; live?: boolean; enabled: boolean }> = [
    { id: 'home', title: 'Home', icon: <House className="w-[14px] h-[14px]" strokeWidth={1.7} />, enabled: true },
    {
      id: 'ai',
      title: 'Vibecode Progress & AI',
      icon: <Bot className="w-[14px] h-[14px]" strokeWidth={1.7} />,
      live: aiRunning,
      enabled: modules.aiConsole,
    },
    {
      id: 'shelf',
      title: 'Shelf & Files',
      icon: <Inbox className="w-[14px] h-[14px]" strokeWidth={1.7} />,
      badge: shelfCount || undefined,
      enabled: modules.shelf,
    },
    {
      id: 'clip',
      title: 'Clipboard',
      icon: <ClipboardList className="w-[14px] h-[14px]" strokeWidth={1.7} />,
      enabled: modules.clipboard,
    },
    {
      id: 'ask',
      title: 'Ask Bubob about screen (Alt+Shift+B)',
      icon: <MessageSquare className="w-[14px] h-[14px]" strokeWidth={1.7} />,
      enabled: true,
    },
  ];

  return (
    <div className="relative h-10 px-3 flex items-center justify-between">
      <div className="flex items-center gap-0.5">
        {tabs
          .filter((t) => t.enabled)
          .map((t) => (
            <button
              key={t.id}
              type="button"
              title={t.title}
              onClick={() => setTab(t.id)}
              className={`relative w-7 h-7 rounded-full flex items-center justify-center transition-colors duration-150 ${
                tab === t.id ? 'bg-white/[0.11] text-zinc-50' : 'text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.05]'
              }`}
            >
              {t.icon}
              {t.live && (
                <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-orange-500 bubob-led-breathe" />
              )}
              {t.badge ? (
                <span className="absolute top-0.5 right-0.5 min-w-[12px] h-[12px] px-[3px] rounded-full bg-orange-500 text-[8px] leading-[12px] font-mono-num text-black text-center">
                  {t.badge}
                </span>
              ) : null}
            </button>
          ))}
      </div>

      {face && <div className="absolute left-1/2 top-[5px] -translate-x-1/2">{face}</div>}

      <div className="flex items-center gap-0.5">
        <button
          type="button"
          title="Screenshot to clipboard + phone"
          onClick={() => void window.bubob?.captureScreenshotFile()}
          className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-500 hover:text-zinc-100 hover:bg-white/[0.06] transition-colors"
        >
          <Camera className="w-[13.5px] h-[13.5px]" strokeWidth={1.7} />
        </button>
        <button
          type="button"
          title={isRecording ? 'Stop recording' : 'Record screen'}
          onClick={onToggleRecording}
          className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors ${
            isRecording ? 'bg-red-500/20 text-red-300' : 'text-zinc-500 hover:text-zinc-100 hover:bg-white/[0.06]'
          }`}
        >
          <Video className="w-[13.5px] h-[13.5px]" strokeWidth={1.7} />
        </button>
        <button
          type="button"
          title="Mute microphone (Ctrl+Alt+M)"
          onClick={() => void window.bubob?.toggleMicMute()}
          className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors ${
            micMuted ? 'bg-red-500/20 text-red-300' : 'text-zinc-500 hover:text-zinc-100 hover:bg-white/[0.06]'
          }`}
        >
          {micMuted ? <MicOff className="w-[13.5px] h-[13.5px]" strokeWidth={1.7} /> : <Mic className="w-[13.5px] h-[13.5px]" strokeWidth={1.7} />}
        </button>
        <button
          type="button"
          title="Standby Lock Display (Ctrl+Alt+L)"
          onClick={() => void window.bubob?.setStandbyMode()}
          className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors ${
            standbyActive ? 'bg-orange-500/20 text-orange-300' : 'text-zinc-500 hover:text-zinc-100 hover:bg-white/[0.06]'
          }`}
        >
          <Monitor className="w-[13.5px] h-[13.5px]" strokeWidth={1.7} />
        </button>
        <button
          type="button"
          title={keepAwake ? 'Keep Awake is on — click to let the PC sleep' : 'Keep Awake (no sleep, screen stays on)'}
          onClick={() => void window.bubob?.setKeepAwake(keepAwake ? null : 0)}
          className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors ${
            keepAwake ? 'bg-orange-500/20 text-orange-300' : 'text-zinc-500 hover:text-zinc-100 hover:bg-white/[0.06]'
          }`}
        >
          <Coffee className="w-[13.5px] h-[13.5px]" strokeWidth={1.7} />
        </button>
        <button
          type="button"
          title="Control Center"
          onClick={() => void window.bubob?.openControlCenter('overview')}
          className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-500 hover:text-zinc-100 hover:bg-white/[0.06] transition-colors"
        >
          <Settings className="w-[13.5px] h-[13.5px]" strokeWidth={1.7} />
        </button>
        <button
          type="button"
          title="Collapse (Esc)"
          onClick={onClose}
          className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.07] transition-colors"
        >
          <ChevronUp className="w-[14px] h-[14px]" strokeWidth={1.9} />
        </button>
      </div>
    </div>
  );
}

function BannerView({
  snapshot,
  banner,
  face,
  onDismiss,
  onOpenShelf,
}: {
  snapshot: HubSnapshot;
  banner: Banner | null;
  face: React.ReactNode;
  onDismiss: () => void;
  onOpenShelf: () => void;
}) {
  const stop = (fn: () => void) => (e: React.MouseEvent) => {
    e.stopPropagation();
    fn();
  };
  const primary =
    'h-7 px-3 rounded-full bg-zinc-100 hover:bg-white text-zinc-950 text-[11.5px] font-medium active:scale-95 transition-[transform,background-color] duration-150';
  const ghost =
    'h-7 px-3 rounded-full bg-white/[0.08] hover:bg-white/[0.13] text-zinc-200 text-[11.5px] active:scale-95 transition-[transform,background-color] duration-150';

  let title: React.ReactNode = null;
  let body: React.ReactNode = null;
  let actions: React.ReactNode = null;
  let lead: React.ReactNode = face;

  const approval = snapshot.pendingApprovals[0];
  if (!banner && approval) {
    // Sleek compact top-edge approval bar matching Image 4: 🟠 Allow: <cmd>? [Allow] [Deny] [Mascot]
    const label = approval.detail || approval.title || approval.toolName;
    return (
      <div className="px-4 h-[48px] flex items-center gap-2.5 notch-content-in">
        <span className="w-2.5 h-2.5 rounded-full bg-orange-500 bubob-led-breathe shrink-0" />
        <div className="flex-1 min-w-0 text-[12.5px] font-medium text-zinc-50 truncate" title={label}>
          Allow: <span className="font-code text-zinc-200">{label}</span>
          {!label.endsWith('?') ? '?' : ''}
        </div>
        {snapshot.pendingApprovals.length > 1 && (
          <span className="text-[10px] font-mono-num text-zinc-500 shrink-0">+{snapshot.pendingApprovals.length - 1}</span>
        )}
        <button
          type="button"
          className="h-7 px-3.5 rounded-full bg-[#d9f99d] hover:bg-[#ecfccb] text-zinc-950 text-[11.5px] font-semibold active:scale-95 transition-[transform,background-color] duration-150 shrink-0"
          onClick={stop(() => void window.bubob?.resolveApproval(approval.id, 'allow'))}
        >
          Allow
        </button>
        <button
          type="button"
          className="h-7 px-3 rounded-full bg-red-950/75 hover:bg-red-950 text-red-300 ring-1 ring-inset ring-red-400/20 text-[11.5px] font-medium active:scale-95 transition-[transform,background-color] duration-150 shrink-0"
          onClick={stop(() => void window.bubob?.resolveApproval(approval.id, 'deny'))}
        >
          Deny
        </button>
        <span className="shrink-0 flex items-center pl-0.5">{face}</span>
      </div>
    );
  } else if (banner?.kind === 'notif') {
    const n = banner.notif;
    lead = (
      <span className="w-9 h-9 rounded-full bg-white/[0.07] flex items-center justify-center shrink-0">
        <Bell className="w-4 h-4 text-orange-400" strokeWidth={1.6} />
      </span>
    );
    title = n.title;
    body = n.body;
    actions = n.reminderId ? (
      <>
        <button
          type="button"
          className={ghost}
          onClick={stop(() => {
            void window.bubob?.snoozeReminder(n.reminderId!, 10);
            onDismiss();
          })}
        >
          10 min
        </button>
        <button
          type="button"
          className={primary}
          onClick={stop(() => {
            void window.bubob?.completeReminder(n.reminderId!);
            onDismiss();
          })}
        >
          Done
        </button>
      </>
    ) : (
      <button type="button" className={ghost} onClick={stop(onDismiss)}>
        OK
      </button>
    );
  } else if (banner?.kind === 'agent') {
    title = `${banner.session.label} finished`;
    body = banner.session.latestSummary || banner.session.project;
    actions = (
      <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
        <Check className="w-3.5 h-3.5" strokeWidth={2} /> done
      </span>
    );
  } else if (banner?.kind === 'file') {
    title = banner.file.name;
    body = 'Received from phone';
    actions = (
      <>
        <button type="button" className={ghost} onClick={stop(onOpenShelf)}>
          Shelf
        </button>
        <button
          type="button"
          className={primary}
          onClick={stop(() => {
            void window.bubob?.openFile(banner.file.localPath);
            onDismiss();
          })}
        >
          Open
        </button>
      </>
    );
  } else if (banner?.kind === 'shot') {
    lead = banner.shot.thumbnailDataUrl ? (
      <img src={banner.shot.thumbnailDataUrl} alt="" className="w-11 h-11 rounded-xl object-cover ring-1 ring-white/15 shrink-0" />
    ) : (
      face
    );
    title = 'Screenshot from phone';
    body = <span>Copied — <span className="font-mono-num text-orange-300">Ctrl+V</span> to paste</span>;
    actions = (
      <button
        type="button"
        className={primary}
        onClick={stop(() => {
          void window.bubob?.openFile(banner.shot.filePath);
          onDismiss();
        })}
      >
        Open
      </button>
    );
  }

  return (
    <div className="px-4 pt-2.5 pb-3.5 flex items-center gap-3 notch-content-in">
      <span className="shrink-0 flex items-center">{lead}</span>
      <div className="flex-1 min-w-0">
        <div className="text-[13px] font-medium text-zinc-50 truncate">{title}</div>
        {body && <div className="text-[11.5px] text-zinc-400 truncate">{body}</div>}
      </div>
      <div className="flex items-center gap-1.5 shrink-0">{actions}</div>
    </div>
  );
}

import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowBigUp,
  ArrowDownToLine,
  BatteryCharging,
  BatteryLow,
  BatteryMedium,
  CalendarClock,
  ClipboardCheck,
  Check,
  Copy,
  File,
  FileArchive,
  FileAudio,
  FileCode2,
  FileImage,
  FileText,
  FileVideo,
  FolderOpen,
  Image as ImageIcon,
  Link2,
  Mic,
  MicOff,
  Moon,
  Music2,
  Pause,
  Play,
  Plus,
  Power,
  QrCode,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Timer,
  Trash2,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { ControlSection, HubSnapshot, HudEvent, TransferFileItem } from '../../shared/types';
import { formatBytes, formatClock } from '../utils/format';
import { levelBars } from '../../shared/hud';
import { PRAYER_LABEL } from '../../shared/prayerTimes';
import { formatUntil, isMonevDue, type LiveActivity } from './activity';
import { useMonev } from './MonevCard';
import { VibecodeHeroBody } from './VibecodeCard';

const ICON = { strokeWidth: 1.6 } as const;

function openCC(section?: ControlSection) {
  void window.bubob?.openControlCenter(section);
}

/* ───────────────────────── Live activity ears ───────────────────────── */

/* Live output level, shared by every EqBars on screen (one IPC listener). */
type LevelListener = (bars: number[] | null) => void;
const levelListeners = new Set<LevelListener>();
let levelUnsub: (() => void) | null = null;
let levelBarsNow: number[] | null = null;

function subscribeLevel(fn: LevelListener): () => void {
  levelListeners.add(fn);
  if (!levelUnsub && window.bubob?.onAudioLevel) {
    levelUnsub = window.bubob.onAudioLevel((level) => {
      levelBarsNow = level ? levelBars(level, levelBarsNow ?? undefined) : null;
      for (const l of levelListeners) l(levelBarsNow);
    });
  }
  return () => {
    levelListeners.delete(fn);
    if (levelListeners.size === 0 && levelUnsub) {
      levelUnsub();
      levelUnsub = null;
      levelBarsNow = null;
    }
  };
}

/**
 * Music bars. With the live meter on they follow the real sound (styles are written
 * straight to the DOM, so 10 updates/s never re-render React); otherwise, or when the
 * level stops arriving, they fall back to the CSS bounce.
 */
export function EqBars({ tone = 'accent', size = 12 }: { tone?: 'accent' | 'white'; size?: number }) {
  const color = tone === 'accent' ? 'bg-orange-400' : 'bg-zinc-200';
  const refs = useRef<Array<HTMLSpanElement | null>>([]);
  useEffect(
    () =>
      subscribeLevel((bars) => {
        refs.current.forEach((el, i) => {
          if (!el) return;
          if (bars) {
            el.style.animation = 'none';
            el.style.transform = `scaleY(${bars[i] ?? 0.2})`;
          } else {
            el.style.animation = '';
            el.style.transform = '';
          }
        });
      }),
    [],
  );
  return (
    <span className="inline-flex items-end gap-[2px]" style={{ height: size }} aria-hidden="true">
      {[1, 2, 3, 4].map((n, i) => (
        <span
          key={n}
          ref={(el) => {
            refs.current[i] = el;
          }}
          className={`w-[2.5px] h-full rounded-full ${color} eq-bar-${n} eq-live`}
        />
      ))}
    </span>
  );
}

function useTicker(active: boolean, ms = 1000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [active, ms]);
  return now;
}

/** Left + right "ears" around the face while collapsed (a hook: call unconditionally). */
export function useActivityEars({
  activity,
  snapshot,
}: {
  activity: LiveActivity;
  snapshot: HubSnapshot;
}): { left: React.ReactNode; right: React.ReactNode } {
  const now = useTicker(
    activity.kind === 'recording' ||
      activity.kind === 'call' ||
      activity.kind === 'event' ||
      activity.kind === 'prayer' ||
      activity.kind === 'timer',
  );

  switch (activity.kind) {
    case 'voice':
      return {
        left: <Mic className="w-3.5 h-3.5 text-red-400" {...ICON} />,
        right: (
          <span className="w-12 h-1 rounded-full bg-white/12 overflow-hidden">
            <span
              className="block h-full rounded-full bg-red-400 hud-fill"
              style={{ width: `${Math.min(100, Math.round(activity.level * 100))}%` }}
            />
          </span>
        ),
      };
    case 'recording':
      return {
        left: <span className="w-2 h-2 rounded-full bg-red-500 rec-pulse" />,
        right: (
          <span className="font-mono-num text-[11px] text-zinc-200">
            {formatClock((now - activity.startedAt) / 1000)}
          </span>
        ),
      };
    case 'call':
      return {
        left: activity.muted ? (
          <MicOff className="w-3.5 h-3.5 text-red-400" {...ICON} />
        ) : (
          <Mic className="w-3.5 h-3.5 text-emerald-400" {...ICON} />
        ),
        right: (
          <span className="font-mono-num text-[11px] text-zinc-200">
            {activity.startedAt ? formatClock((now - activity.startedAt) / 1000) : 'live'}
          </span>
        ),
      };
    case 'shutdown':
      return {
        left: <Power className="w-3.5 h-3.5 text-red-400" {...ICON} />,
        right: <span className="font-mono-num text-[11px] text-red-200">{formatClock(activity.remainingSec)}</span>,
      };
    case 'event':
      return {
        left: <CalendarClock className="w-3.5 h-3.5 text-orange-400" {...ICON} />,
        right: (
          <span className="font-mono-num text-[11px] text-zinc-200">{formatUntil(activity.startsAt, now)}</span>
        ),
      };
    case 'agent':
      return {
        left: (
          <span className="flex items-center gap-1.5 min-w-0">
            <span className="w-1.5 h-1.5 rounded-full bg-orange-500 bubob-led-breathe shrink-0" />
            <span className="text-[11px] text-zinc-300 truncate max-w-[70px]">{shortAgent(activity.agent.label)}</span>
          </span>
        ),
        right: <span className="thinking-dots" aria-label="working"><i /><i /><i /></span>,
      };
    case 'timer':
      return {
        left: (
          <span className="flex items-center gap-1.5 min-w-0">
            <Timer className="w-3.5 h-3.5 text-orange-400 shrink-0" {...ICON} />
            <span className="text-[11px] text-zinc-300 truncate max-w-[72px]">{activity.count > 1 ? `${activity.count} timers` : activity.label}</span>
          </span>
        ),
        right: (
          <span className="font-mono-num text-[11px] text-zinc-200">{formatClock(Math.max(0, (activity.endsAt - now) / 1000))}</span>
        ),
      };
    case 'download':
      return {
        left: (
          <span className="flex items-center gap-1.5 min-w-0">
            <ArrowDownToLine className="w-3.5 h-3.5 text-orange-400 shrink-0" {...ICON} />
            <span className="text-[11px] text-zinc-300 truncate max-w-[80px]">{activity.name}</span>
          </span>
        ),
        right: <span className="font-mono-num text-[11px] text-zinc-400">{formatBytes(activity.sizeBytes)}</span>,
      };
    case 'prayer':
      return {
        left: (
          <span className="flex items-center gap-1.5">
            <Moon className="w-3.5 h-3.5 text-orange-400" {...ICON} />
            <span className="text-[11px] text-zinc-300">{PRAYER_LABEL[activity.name]}</span>
          </span>
        ),
        right: (
          <span className="font-mono-num text-[11px] text-zinc-200">{formatUntil(activity.startsAt, now)}</span>
        ),
      };
    case 'monev':
      return {
        left: (
          <span className="flex items-center gap-1.5">
            <ClipboardCheck className="w-3.5 h-3.5 text-orange-400" {...ICON} />
            <span className="text-[11px] text-zinc-300">Monev</span>
          </span>
        ),
        right: <span className="w-1.5 h-1.5 rounded-full bg-orange-500 bubob-led-breathe" />,
      };
    case 'pomodoro':
      return {
        left: <Timer className="w-3.5 h-3.5 text-orange-400" {...ICON} />,
        right: <span className="font-mono-num text-[11px] text-zinc-200">{formatClock(activity.remainingSec)}</span>,
      };
    case 'media':
      return {
        left: snapshot.media.thumbnailDataUrl ? (
          <img
            src={snapshot.media.thumbnailDataUrl}
            alt=""
            className="w-[22px] h-[22px] rounded-[6px] object-cover"
          />
        ) : (
          <Music2 className="w-3.5 h-3.5 text-zinc-300" {...ICON} />
        ),
        right: <EqBars />,
      };
    default:
      return { left: null, right: null };
  }
}

function shortAgent(label: string): string {
  return label.replace(/\s*code$/i, '').trim() || label;
}

/* ───────────────────────── HUD ───────────────────────── */

export function HudView({ event }: { event: HudEvent }) {
  let icon: React.ReactNode;
  let fill = 'bg-zinc-100';
  let label = `${event.value}`;

  if (event.kind === 'volume') {
    icon = event.muted || event.value === 0
      ? <VolumeX className="w-4 h-4 text-zinc-400" {...ICON} />
      : event.value < 50
        ? <Volume1 className="w-4 h-4 text-zinc-100" {...ICON} />
        : <Volume2 className="w-4 h-4 text-zinc-100" {...ICON} />;
    if (event.muted) {
      fill = 'bg-zinc-600';
      label = 'mute';
    }
  } else if (event.kind === 'brightness') {
    icon = <Sun className="w-4 h-4 text-zinc-100" {...ICON} />;
  } else if (event.kind === 'battery') {
    icon = event.charging
      ? <BatteryCharging className="w-4 h-4 text-emerald-400" {...ICON} />
      : event.value <= 20
        ? <BatteryLow className="w-4 h-4 text-red-400" {...ICON} />
        : <BatteryMedium className="w-4 h-4 text-zinc-100" {...ICON} />;
    fill = event.charging ? 'bg-emerald-400' : event.value <= 20 ? 'bg-red-400' : 'bg-zinc-100';
  } else if (event.kind === 'capslock') {
    const on = event.value > 0;
    return (
      <div className="h-full w-full px-4 flex items-center gap-3 notch-content-in">
        <span className={`shrink-0 w-6 h-6 rounded-lg grid place-items-center ${on ? 'bg-orange-400 text-zinc-950' : 'bg-white/10 text-zinc-300'}`}>
          <ArrowBigUp className="w-4 h-4" {...ICON} />
        </span>
        <span className="flex-1 text-[12px] text-zinc-200">Caps Lock</span>
        <span className={`text-[11px] font-semibold ${on ? 'text-orange-300' : 'text-zinc-500'}`}>{on ? 'ON' : 'off'}</span>
      </div>
    );
  } else {
    icon = event.muted
      ? <MicOff className="w-4 h-4 text-red-400" {...ICON} />
      : <Mic className="w-4 h-4 text-emerald-400" {...ICON} />;
    fill = event.muted ? 'bg-red-400' : 'bg-emerald-400';
    label = event.muted ? 'off' : 'live';
  }

  const showBar = event.kind !== 'mic';

  return (
    <div className="h-full w-full px-4 flex items-center gap-3 notch-content-in">
      <span className="shrink-0">{icon}</span>
      {showBar ? (
        <span className="flex-1 h-[5px] rounded-full bg-white/12 overflow-hidden">
          <span className={`block h-full rounded-full ${fill} hud-fill`} style={{ width: `${event.value}%` }} />
        </span>
      ) : (
        <span className="flex-1 text-[12px] text-zinc-200">Microphone</span>
      )}
      <span className="w-9 text-right font-mono-num text-[11px] text-zinc-300 shrink-0">
        {showBar && label === `${event.value}` ? `${event.value}` : label}
      </span>
    </div>
  );
}

/* ───────────────────────── Expanded: Wide Horizontal Bento Home ───────────────────────── */

export function NotchHome({
  snapshot,
  heroFace,
  onOpenAi,
  onAsk,
}: {
  snapshot: HubSnapshot;
  heroFace: React.ReactNode;
  onOpenAi: () => void;
  onAsk: () => void;
}) {
  const { media, lyrics, pomodoro } = snapshot;
  const now = useTicker(true, 15_000);
  const d = new Date(now);
  const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  const dateStr = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  const agQuota = snapshot.ai.antigravityQuota?.remainingPercent ?? 100;
  const isPlaying = media.active && media.status === 'playing';
  const monevDueNow = snapshot.notchModules.monev && isMonevDue(snapshot.monev, now);
  const monev = useMonev();
  const anyWorking = snapshot.agents.some((a) => a.status === 'working');

  const controlMedia = (a: 'play_pause' | 'next' | 'prev') => (e: React.MouseEvent) => {
    e.stopPropagation();
    void window.bubob?.mediaControl(a);
  };

  return (
    <div className="px-3.5 pb-3.5 space-y-2">
      <div className="grid grid-cols-[1.2fr_1fr] gap-2.5 items-stretch">
        {/* Left Hero Bento Card: Glowing Bubob Mascot + Live Vibecoding Progress */}
        <div className="rounded-[18px] bg-white/[0.045] ring-1 ring-inset ring-white/[0.07] p-3 flex items-center gap-3 min-h-[156px] min-w-0">
          <div
            className="relative w-[70px] h-[70px] shrink-0 rounded-[20px] bg-[#0b0b0e] ring-1 ring-inset ring-white/[0.08] flex items-center justify-center"
            style={{
              boxShadow: anyWorking
                ? '0 0 18px -2px rgba(249,115,22,0.28)'
                : '0 0 12px -4px rgba(249,115,22,0.14)',
            }}
          >
            <span className="relative flex items-center justify-center">{heroFace}</span>
          </div>

          <VibecodeHeroBody snapshot={snapshot} onOpenAi={onOpenAi} onAsk={onAsk} />
        </div>

        {/* Right 2×2 Bento Tile Grid */}
        <div className="grid grid-cols-2 grid-rows-2 gap-2.5 min-w-0">
          {/* Tile 1: Spotify / Media */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => void window.bubob?.mediaControl('play_pause')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                void window.bubob?.mediaControl('play_pause');
              }
            }}
            title={media.active ? `${media.title} — click to ${isPlaying ? 'pause' : 'play'}` : 'Spotify / Media'}
            className="group relative rounded-[16px] bg-white/[0.045] hover:bg-white/[0.075] ring-1 ring-inset ring-white/[0.06] px-2.5 py-2 flex items-center gap-2.5 min-w-0 cursor-pointer transition-colors"
          >
            <div className="relative w-9 h-9 rounded-[11px] shrink-0 overflow-hidden flex items-center justify-center bg-emerald-500/20 ring-1 ring-inset ring-emerald-400/30">
              {media.active && media.thumbnailDataUrl ? (
                <img src={media.thumbnailDataUrl} alt="" className="w-full h-full object-cover" />
              ) : isPlaying ? (
                <EqBars tone="white" size={14} />
              ) : (
                <Music2 className="w-4 h-4 text-emerald-400" {...ICON} />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[12.5px] font-semibold text-zinc-100 truncate leading-tight">
                {media.active ? media.title || 'Playing' : 'Spotify'}
              </div>
              <div className="text-[10.5px] text-zinc-500 truncate mt-0.5 leading-tight">
                {media.active ? media.artist || media.sourceApp || 'Music' : 'Music'}
              </div>
            </div>
            {media.active && (
              <div className="hidden group-hover:flex items-center gap-0.5 absolute right-1.5 bottom-1.5 rounded-full bg-black/80 px-1 py-0.5 ring-1 ring-white/10">
                <button type="button" title="Previous" onClick={controlMedia('prev')} className="p-0.5 text-zinc-300 hover:text-white">
                  <SkipBack className="w-3 h-3 fill-current" />
                </button>
                <button type="button" title={isPlaying ? 'Pause' : 'Play'} onClick={controlMedia('play_pause')} className="p-0.5 text-zinc-100 hover:text-white">
                  {isPlaying ? <Pause className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current" />}
                </button>
                <button type="button" title="Next" onClick={controlMedia('next')} className="p-0.5 text-zinc-300 hover:text-white">
                  <SkipForward className="w-3 h-3 fill-current" />
                </button>
              </div>
            )}
          </div>

          {/* Tile 2: Focus / Pomodoro */}
          <button
            type="button"
            onClick={() => void window.bubob?.pomodoroAction('toggle')}
            title={pomodoro.running ? 'Pause focus timer' : 'Start focus timer'}
            className={`rounded-[16px] px-2.5 py-2 flex items-center gap-2.5 text-left min-w-0 transition-colors ring-1 ring-inset ${
              pomodoro.running
                ? 'bg-orange-500/[0.11] hover:bg-orange-500/[0.16] ring-orange-400/30'
                : 'bg-white/[0.045] hover:bg-white/[0.075] ring-white/[0.06]'
            }`}
          >
            <span
              className={`w-9 h-9 rounded-full shrink-0 flex items-center justify-center ring-1 ring-inset ${
                pomodoro.running
                  ? 'bg-orange-500/20 ring-orange-400/40 text-orange-300'
                  : 'bg-orange-500/[0.09] ring-orange-400/20 text-orange-300/90'
              }`}
            >
              <Timer className="w-4 h-4" {...ICON} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[13.5px] font-mono-num font-semibold text-zinc-100 leading-tight">
                {formatClock(pomodoro.remainingSec)}
              </div>
              <div className="text-[10.5px] text-zinc-500 truncate mt-0.5 leading-tight">
                {pomodoro.running ? 'Focusing' : 'Focus'}
              </div>
            </div>
          </button>

          {/* Tile 3: Clock & Date + Antigravity Quota */}
          <button
            type="button"
            onClick={() => openCC('overview')}
            title={`Overview · Antigravity 5h quota ${agQuota}%`}
            className="rounded-[16px] bg-white/[0.045] hover:bg-white/[0.075] ring-1 ring-inset ring-white/[0.06] px-3 py-2 flex flex-col justify-center text-left min-w-0 transition-colors"
          >
            <div className="flex items-baseline justify-between gap-1.5">
              <span className="text-[21px] leading-none font-semibold font-mono-num tracking-[-0.03em] text-zinc-50">
                {timeStr}
              </span>
              <span
                className={`text-[10px] font-mono-num font-medium shrink-0 ${
                  agQuota <= 20 ? 'text-red-400' : agQuota <= 45 ? 'text-orange-300' : 'text-zinc-500'
                }`}
              >
                {agQuota}%
              </span>
            </div>
            <div className="mt-1 text-[10.5px] text-zinc-400 truncate leading-tight">{dateStr}</div>
          </button>

          {/* Tile 4: Settings (or Monev Due alert ONLY on non-holiday weekdays >= 17:00) */}
          {monevDueNow ? (
            <button
              type="button"
              disabled={monev.busy !== null}
              onClick={() => void monev.run('generate_ai_and_fill', 'Monev drafted — check Chrome')}
              title="Monev 17:00+ belum submit — klik untuk Fill with AI"
              className="rounded-[16px] bg-orange-500/[0.11] hover:bg-orange-500/[0.17] ring-1 ring-inset ring-orange-400/35 px-2.5 py-2 flex items-center gap-2.5 text-left min-w-0 transition-colors disabled:opacity-60"
            >
              <span className="w-9 h-9 rounded-[11px] shrink-0 bg-orange-500/20 ring-1 ring-inset ring-orange-400/35 flex items-center justify-center text-orange-300">
                {monev.busy ? <Sparkles className="w-4 h-4 animate-pulse" {...ICON} /> : <ClipboardCheck className="w-4 h-4" {...ICON} />}
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[12.5px] font-semibold text-orange-100 truncate leading-tight">
                  {monev.busy ? 'Drafting…' : 'Monev'}
                </div>
                <div className="text-[10.5px] text-orange-300/80 truncate mt-0.5 leading-tight">
                  {monev.message ? monev.message.text : 'Fill AI · 17:00+'}
                </div>
              </div>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => openCC('notch')}
              title="Open Control Center (colours, sound, standby, pairing)"
              className="rounded-[16px] bg-white/[0.045] hover:bg-white/[0.075] ring-1 ring-inset ring-white/[0.06] px-2.5 py-2 flex items-center gap-2.5 text-left min-w-0 transition-colors"
            >
              <span className="w-9 h-9 rounded-[11px] shrink-0 bg-orange-500/18 ring-1 ring-inset ring-orange-400/25 flex items-center justify-center text-orange-300">
                <SlidersHorizontal className="w-4 h-4" {...ICON} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[12.5px] font-semibold text-zinc-100 truncate leading-tight">Settings</div>
                <div className="text-[10.5px] text-zinc-500 truncate mt-0.5 leading-tight">Colours, sound</div>
              </div>
            </button>
          )}
        </div>
      </div>

      {/* Synced lyrics single-line ticker only when playing with synced lyrics */}
      {isPlaying && snapshot.showLyrics && lyrics.activeLineText && (
        <div className="px-1 text-[11px] leading-snug text-zinc-400 truncate flex items-center gap-2">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
          <span className="text-zinc-200 truncate">{lyrics.activeLineText}</span>
          {lyrics.nextLineText && <span className="text-zinc-600 truncate">· {lyrics.nextLineText}</span>}
        </div>
      )}
    </div>
  );
}

function QuickAction({
  children,
  title,
  onClick,
  active = false,
  tone = 'accent',
}: {
  children: React.ReactNode;
  title: string;
  onClick: () => void;
  active?: boolean;
  tone?: 'accent' | 'danger';
}) {
  const activeCls = tone === 'danger' ? 'bg-red-500/18 text-red-300' : 'bg-orange-500/16 text-orange-300';
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={`w-8 h-8 rounded-full flex items-center justify-center transition-[background-color,color,transform] duration-150 active:scale-90 ${
        active ? activeCls : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.07]'
      }`}
    >
      {children}
    </button>
  );
}

/* ───────────────────────── Expanded: Shelf (Droppy-style) ───────────────────────── */

function fileIcon(name: string) {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'heic'].includes(ext)) return FileImage;
  if (['mp4', 'mov', 'mkv', 'webm', 'avi'].includes(ext)) return FileVideo;
  if (['mp3', 'wav', 'flac', 'm4a', 'ogg', 'aac'].includes(ext)) return FileAudio;
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return FileArchive;
  if (['ts', 'tsx', 'js', 'json', 'py', 'cs', 'dart', 'kt', 'html', 'css', 'md'].includes(ext)) return FileCode2;
  if (['pdf', 'doc', 'docx', 'txt', 'rtf', 'xls', 'xlsx', 'ppt', 'pptx'].includes(ext)) return FileText;
  return File;
}

export function NotchShelf({ snapshot }: { snapshot: HubSnapshot }) {
  const files = snapshot.files;
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [qr, setQr] = useState<{ name: string; url: string; qrDataUrl: string } | null>(null);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const dragPaths = (item: TransferFileItem) =>
    selected.has(item.id) && selected.size > 1
      ? files.filter((f) => selected.has(f.id)).map((f) => f.localPath)
      : [item.localPath];

  const sendQr = async () => {
    const first = files.find((f) => selected.has(f.id)) ?? files[0];
    if (!first) return;
    const res = await window.bubob?.createQuickQrShare(first.id);
    if (res) setQr({ name: first.name, url: res.url, qrDataUrl: res.qrDataUrl });
  };

  const removeSelected = async () => {
    for (const id of selected) await window.bubob?.removeSharedFile(id);
    setSelected(new Set());
  };

  if (qr) {
    return (
      <div className="px-4 pb-4 flex items-center gap-4">
        <img src={qr.qrDataUrl} alt="QR download" className="w-[104px] h-[104px] rounded-xl bg-white p-1.5 shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium text-zinc-100 truncate">{qr.name}</div>
          <div className="mt-1 text-[12px] text-zinc-400 leading-snug">
            Scan with any phone camera on the same Wi-Fi.
          </div>
          <div className="mt-1.5 text-[10.5px] font-mono-num text-zinc-500 truncate">{qr.url}</div>
          <button
            type="button"
            onClick={() => setQr(null)}
            className="mt-2.5 h-7 px-3 rounded-full bg-white/[0.08] hover:bg-white/[0.12] text-[11.5px] text-zinc-200 transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    );
  }

  if (files.length === 0) {
    return (
      <div className="px-4 pb-4">
        <button
          type="button"
          onClick={() => void window.bubob?.pickFilesToShare()}
          className="w-full h-[112px] rounded-2xl border border-dashed border-white/[0.14] hover:border-white/25 hover:bg-white/[0.03] flex flex-col items-center justify-center gap-2 transition-colors"
        >
          <span className="w-9 h-9 rounded-full bg-white/[0.06] flex items-center justify-center">
            <Plus className="w-4 h-4 text-zinc-300" {...ICON} />
          </span>
          <span className="text-[12px] text-zinc-400">Drop files on Bubob to hold them here</span>
        </button>
      </div>
    );
  }

  return (
    <div className="px-4 pb-3.5">
      <div className="grid grid-cols-4 gap-2 max-h-[208px] overflow-y-auto island-scroll pr-0.5">
        {files.map((item) => {
          const Icon = fileIcon(item.name);
          const isSel = selected.has(item.id);
          return (
            <button
              type="button"
              key={item.id}
              draggable
              onDragStart={(e) => {
                e.preventDefault();
                window.bubob?.startFileDrag(dragPaths(item));
              }}
              onClick={() => toggle(item.id)}
              onDoubleClick={() => void window.bubob?.openFile(item.localPath)}
              title={`${item.name} · ${formatBytes(item.sizeBytes)} — drag out, double-click to open`}
              className={`shelf-tile group relative h-[92px] rounded-2xl flex flex-col items-center justify-center gap-1.5 px-1.5 cursor-grab active:cursor-grabbing ${
                isSel ? 'bg-orange-500/12 ring-1 ring-orange-400/60' : 'bg-white/[0.045] hover:bg-white/[0.08]'
              }`}
            >
              <Icon className={`w-7 h-7 ${isSel ? 'text-orange-300' : 'text-zinc-300'}`} strokeWidth={1.3} />
              {item.direction === 'phone_to_pc' && !isSel && (
                <span
                  title="From phone"
                  className="absolute top-2 left-2 w-1.5 h-1.5 rounded-full bg-orange-400"
                />
              )}
              <span className="w-full text-[10.5px] leading-tight text-zinc-300 truncate text-center">{item.name}</span>
              {isSel && (
                <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-orange-500 flex items-center justify-center">
                  <Check className="w-2.5 h-2.5 text-black" strokeWidth={3} />
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex items-center justify-between">
        <span className="text-[11px] text-zinc-500 font-mono-num">
          {selected.size > 0 ? `${selected.size} selected` : `${files.length} on shelf`}
        </span>
        <div className="flex items-center gap-1">
          <QuickAction title="Send to phone via QR" onClick={() => void sendQr()}>
            <QrCode className="w-[15px] h-[15px]" {...ICON} />
          </QuickAction>
          {selected.size > 0 && (
            <QuickAction title="Remove selected" tone="danger" onClick={() => void removeSelected()}>
              <Trash2 className="w-[15px] h-[15px]" {...ICON} />
            </QuickAction>
          )}
          <QuickAction title="Add files" onClick={() => void window.bubob?.pickFilesToShare()}>
            <Plus className="w-[15px] h-[15px]" {...ICON} />
          </QuickAction>
          <QuickAction title="Open drop folder" onClick={() => void window.bubob?.openDropFolder()}>
            <FolderOpen className="w-[15px] h-[15px]" {...ICON} />
          </QuickAction>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── Expanded: Clipboard ───────────────────────── */

function timeAgo(ts: number): string {
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return 'now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

export function NotchClip({ snapshot }: { snapshot: HubSnapshot }) {
  const [copied, setCopied] = useState<string | null>(null);
  const items = [...snapshot.clipboard.items]
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt - a.createdAt)
    .slice(0, 6);

  if (items.length === 0) {
    return (
      <div className="px-4 pb-4 pt-1 text-center text-[12px] text-zinc-500">
        Copy anything — Bubob keeps the last few here.
      </div>
    );
  }

  return (
    <div className="px-2.5 pb-3">
      <ul className="space-y-0.5">
        {items.map((item) => {
          const Icon = item.kind === 'image' ? ImageIcon : item.kind === 'link' ? Link2 : item.kind === 'file' ? File : FileText;
          return (
            <li key={item.id}>
              <button
                type="button"
                onClick={async () => {
                  await window.bubob?.copyClipboardItem(item.id);
                  setCopied(item.id);
                  window.setTimeout(() => setCopied(null), 1200);
                }}
                className="group w-full h-9 px-2 rounded-xl flex items-center gap-2.5 hover:bg-white/[0.06] text-left transition-colors"
              >
                {item.kind === 'image' && item.imageDataUrl ? (
                  <img src={item.imageDataUrl} alt="" className="w-6 h-6 rounded-md object-cover shrink-0" />
                ) : (
                  <Icon className="w-3.5 h-3.5 text-zinc-500 shrink-0" {...ICON} />
                )}
                <span className="flex-1 min-w-0 text-[12px] text-zinc-200 truncate">
                  {item.kind === 'image' ? 'Image' : item.text.replace(/\s+/g, ' ')}
                </span>
                {item.pinned && <span className="w-1 h-1 rounded-full bg-orange-400 shrink-0" title="Pinned" />}
                <span className="w-8 text-right shrink-0 text-[10.5px] font-mono-num text-zinc-600 group-hover:hidden">
                  {timeAgo(item.createdAt)}
                </span>
                <span className="w-8 hidden group-hover:flex justify-end shrink-0">
                  {copied === item.id ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" strokeWidth={2} />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-zinc-400" {...ICON} />
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        onClick={() => openCC('clipboard')}
        className="mt-1.5 w-full h-7 rounded-full text-[11.5px] text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.05] transition-colors"
      >
        Full history & snippets
      </button>
    </div>
  );
}

export function CloseIcon() {
  return <X className="w-3.5 h-3.5" {...ICON} />;
}

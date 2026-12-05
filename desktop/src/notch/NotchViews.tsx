import React, { useEffect, useState } from 'react';
import {
  BatteryCharging,
  BatteryLow,
  BatteryMedium,
  CalendarClock,
  Camera,
  ClipboardCheck,
  Check,
  Code2,
  Copy,
  File,
  FileArchive,
  FileAudio,
  FileCode2,
  FileImage,
  FileText,
  FileVideo,
  FolderOpen,
  Gauge,
  Image as ImageIcon,
  Link2,
  MessageSquare,
  Mic,
  MicOff,
  Monitor,
  Music2,
  Pause,
  Play,
  Plus,
  Power,
  QrCode,
  SkipBack,
  SkipForward,
  Smartphone,
  Sun,
  Timer,
  Trash2,
  Video,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { ControlSection, HubSnapshot, HudEvent, TransferFileItem } from '../../shared/types';
import { formatBytes, formatClock, formatShortHours } from '../utils/format';
import { formatUntil, type LiveActivity } from './activity';
import { MonevStrip } from './MonevCard';

const ICON = { strokeWidth: 1.6 } as const;

function openCC(section?: ControlSection) {
  void window.bubob?.openControlCenter(section);
}

/* ───────────────────────── Live activity ears ───────────────────────── */

export function EqBars({ tone = 'accent', size = 12 }: { tone?: 'accent' | 'white'; size?: number }) {
  const color = tone === 'accent' ? 'bg-orange-400' : 'bg-zinc-200';
  return (
    <span className="inline-flex items-end gap-[2px]" style={{ height: size }} aria-hidden="true">
      <span className={`w-[2.5px] h-full rounded-full ${color} eq-bar-1`} />
      <span className={`w-[2.5px] h-full rounded-full ${color} eq-bar-2`} />
      <span className={`w-[2.5px] h-full rounded-full ${color} eq-bar-3`} />
      <span className={`w-[2.5px] h-full rounded-full ${color} eq-bar-4`} />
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
    activity.kind === 'recording' || activity.kind === 'call' || activity.kind === 'event',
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

/* ───────────────────────── Expanded: Home ───────────────────────── */

export function NotchHome({
  snapshot,
  isRecording,
  onToggleRecording,
  onAsk,
}: {
  snapshot: HubSnapshot;
  isRecording: boolean;
  onToggleRecording: () => void;
  onAsk: () => void;
}) {
  const { media, lyrics } = snapshot;
  const modules = snapshot.notchModules;
  return (
    <div className="px-4 pb-3.5 space-y-3">
      {media.active ? <NowPlaying snapshot={snapshot} /> : <IdleGlance snapshot={snapshot} />}

      {media.active && snapshot.showLyrics && lyrics.activeLineText && (
        <div className="text-[12px] leading-snug text-zinc-300 truncate -mt-1">
          <span className="text-zinc-100">{lyrics.activeLineText}</span>
          {lyrics.nextLineText && <span className="text-zinc-600"> · {lyrics.nextLineText}</span>}
        </div>
      )}

      {modules.glances && <Glances snapshot={snapshot} />}

      {modules.monev && <MonevStrip monev={snapshot.monev} />}

      <div className="flex items-center justify-between pt-0.5">
        <div className="flex items-center gap-1">
          <QuickAction title="Screenshot to clipboard + phone" onClick={() => void window.bubob?.captureScreenshotFile()}>
            <Camera className="w-[15px] h-[15px]" {...ICON} />
          </QuickAction>
          <QuickAction
            title={isRecording ? 'Stop recording' : 'Record screen'}
            active={isRecording}
            tone="danger"
            onClick={onToggleRecording}
          >
            <Video className="w-[15px] h-[15px]" {...ICON} />
          </QuickAction>
          <QuickAction
            title="Mute microphone (Ctrl+Alt+M)"
            active={snapshot.mic.muted}
            tone="danger"
            onClick={() => void window.bubob?.toggleMicMute()}
          >
            {snapshot.mic.muted ? <MicOff className="w-[15px] h-[15px]" {...ICON} /> : <Mic className="w-[15px] h-[15px]" {...ICON} />}
          </QuickAction>
          <QuickAction
            title="Standby display (Ctrl+Alt+L)"
            active={snapshot.standbyActive}
            onClick={() => void window.bubob?.setStandbyMode()}
          >
            <Monitor className="w-[15px] h-[15px]" {...ICON} />
          </QuickAction>
          <QuickAction title="Ask Bubob about your screen (Alt+Shift+B)" onClick={onAsk}>
            <MessageSquare className="w-[15px] h-[15px]" {...ICON} />
          </QuickAction>
        </div>
        <button
          type="button"
          onClick={() => openCC('phone')}
          title={snapshot.connectedPhones > 0 ? `${snapshot.connectedPhones} phone linked` : 'Pair a phone'}
          className="inline-flex items-center gap-1.5 h-7 px-2 rounded-full text-[11px] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] transition-colors"
        >
          <Smartphone className="w-3.5 h-3.5" {...ICON} />
          <span
            className={`w-1.5 h-1.5 rounded-full ${snapshot.connectedPhones > 0 ? 'bg-emerald-400' : 'bg-zinc-600'}`}
          />
        </button>
      </div>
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

function NowPlaying({ snapshot }: { snapshot: HubSnapshot }) {
  const { media } = snapshot;
  const isPlaying = media.status === 'playing';
  const pct = media.durationSec > 0 ? Math.min(100, (media.positionSec / media.durationSec) * 100) : 0;
  const control = (a: 'play_pause' | 'next' | 'prev') => void window.bubob?.mediaControl(a);

  return (
    <div className="flex items-center gap-3.5">
      <div className="relative w-[58px] h-[58px] shrink-0">
        {media.thumbnailDataUrl ? (
          <>
            <img
              src={media.thumbnailDataUrl}
              alt=""
              aria-hidden="true"
              className="absolute inset-1 w-[50px] h-[50px] rounded-[14px] object-cover blur-md opacity-60 scale-110"
            />
            <img
              src={media.thumbnailDataUrl}
              alt={media.title}
              className={`relative w-[58px] h-[58px] rounded-[14px] object-cover ring-1 ring-white/10 transition-transform duration-500 ${
                isPlaying ? 'scale-100' : 'scale-[0.92]'
              }`}
            />
          </>
        ) : (
          <div className="w-[58px] h-[58px] rounded-[14px] bg-white/[0.06] flex items-center justify-center">
            <Music2 className="w-5 h-5 text-zinc-500" {...ICON} />
          </div>
        )}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-medium text-zinc-50 truncate">{media.title || 'Unknown track'}</span>
          {isPlaying && <EqBars size={10} />}
        </div>
        <div className="text-[12px] text-zinc-400 truncate">{media.artist || media.sourceApp}</div>
        {media.durationSec > 0 && (
          <div className="mt-2 flex items-center gap-2 font-mono-num text-[10px] text-zinc-500">
            <span>{formatClock(media.positionSec)}</span>
            <span className="flex-1 h-[3px] rounded-full bg-white/10 overflow-hidden">
              <span
                className={`block h-full rounded-full ${isPlaying ? 'bg-zinc-100' : 'bg-zinc-500'} progress-fill`}
                style={{ width: `${pct}%` }}
              />
            </span>
            <span>-{formatClock(Math.max(0, media.durationSec - media.positionSec))}</span>
          </div>
        )}
      </div>

      <div className="flex items-center gap-0.5 shrink-0">
        <button type="button" title="Previous" onClick={() => control('prev')} className="media-btn">
          <SkipBack className="w-4 h-4 fill-current" strokeWidth={1.2} />
        </button>
        <button
          type="button"
          title={isPlaying ? 'Pause' : 'Play'}
          onClick={() => control('play_pause')}
          className="w-9 h-9 rounded-full bg-zinc-100 text-zinc-950 flex items-center justify-center hover:bg-white active:scale-90 transition-[transform,background-color] duration-150"
        >
          {isPlaying ? <Pause className="w-4 h-4 fill-current" strokeWidth={1} /> : <Play className="w-4 h-4 fill-current ml-0.5" strokeWidth={1} />}
        </button>
        <button type="button" title="Next" onClick={() => control('next')} className="media-btn">
          <SkipForward className="w-4 h-4 fill-current" strokeWidth={1.2} />
        </button>
      </div>
    </div>
  );
}

function IdleGlance({ snapshot }: { snapshot: HubSnapshot }) {
  const now = useTicker(true, 15_000);
  const d = new Date(now);
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  const date = d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
  const weather = snapshot.widgets.weather;
  const nextEvent = [...snapshot.calendarEvents]
    .filter((e) => e.startAt > now)
    .sort((a, b) => a.startAt - b.startAt)[0];

  return (
    <div className="flex items-end justify-between gap-4">
      <div>
        <div className="font-display text-[38px] leading-none font-light tracking-[-0.03em] text-zinc-50 font-mono-num">
          {time}
        </div>
        <div className="mt-1.5 text-[12px] text-zinc-400">{date}</div>
      </div>
      <div className="text-right min-w-0 pb-0.5">
        {weather && (
          <div className="text-[12px] text-zinc-300">
            <span className="font-mono-num text-zinc-100">{Math.round(weather.tempC)}°</span>{' '}
            <span className="text-zinc-500">{weather.condition}</span>
          </div>
        )}
        {nextEvent && (
          <div className="mt-0.5 text-[11px] text-zinc-500 truncate max-w-[200px]">
            {new Date(nextEvent.startAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}
            {' · '}
            <span className="text-zinc-300">{nextEvent.title}</span>
          </div>
        )}
      </div>
    </div>
  );
}

function Glances({ snapshot }: { snapshot: HubSnapshot }) {
  const ag = snapshot.ai.antigravityQuota?.remainingPercent ?? 100;
  const working = snapshot.agents.find((a) => a.status === 'working');
  const items: Array<{ key: string; icon: React.ReactNode; text: string; tone?: string; onClick: () => void; title: string }> = [
    {
      key: 'code',
      icon: <Code2 className="w-3.5 h-3.5" {...ICON} />,
      text: formatShortHours(snapshot.coding.todaySeconds),
      tone: snapshot.coding.isCodingNow ? 'text-orange-300' : undefined,
      onClick: () => openCC('overview'),
      title: `Coding today · ${snapshot.coding.streakDays}d streak`,
    },
    {
      key: 'quota',
      icon: <Gauge className="w-3.5 h-3.5" {...ICON} />,
      text: `${ag}%`,
      tone: ag <= 20 ? 'text-red-300' : undefined,
      onClick: () => openCC('overview'),
      title: 'Antigravity 5h quota remaining',
    },
    {
      key: 'pomo',
      icon: <Timer className="w-3.5 h-3.5" {...ICON} />,
      text: formatClock(snapshot.pomodoro.remainingSec),
      tone: snapshot.pomodoro.running ? 'text-orange-300' : undefined,
      onClick: () => void window.bubob?.pomodoroAction('toggle'),
      title: snapshot.pomodoro.running ? 'Pause focus timer' : 'Start focus timer',
    },
  ];
  if (working) {
    items.push({
      key: 'agent',
      icon: <span className="w-1.5 h-1.5 rounded-full bg-orange-500 bubob-led-breathe" />,
      text: shortAgent(working.label),
      onClick: () => openCC('overview'),
      title: working.latestSummary || `${working.label} is working`,
    });
  }

  return (
    <div className="flex items-center rounded-full bg-white/[0.045] ring-1 ring-inset ring-white/[0.06] h-8 px-1">
      {items.map((it, idx) => (
        <React.Fragment key={it.key}>
          {idx > 0 && <span className="w-px h-3.5 bg-white/[0.08]" />}
          <button
            type="button"
            title={it.title}
            onClick={it.onClick}
            className={`flex-1 min-w-0 h-6 inline-flex items-center justify-center gap-1.5 rounded-full text-[11.5px] font-mono-num hover:bg-white/[0.06] transition-colors ${
              it.tone ?? 'text-zinc-300'
            }`}
          >
            <span className="text-zinc-500 shrink-0 flex items-center">{it.icon}</span>
            <span className="truncate">{it.text}</span>
          </button>
        </React.Fragment>
      ))}
    </div>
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

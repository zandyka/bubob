import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowDownUp,
  BatteryCharging,
  Bell,
  Check,
  ChevronUp,
  ClipboardList,
  Code2,
  Cpu,
  FileText,
  Gauge,
  GripHorizontal,
  HardDrive,
  LayoutGrid,
  MemoryStick,
  MessageSquare,
  Mic,
  MicOff,
  Monitor,
  Pause,
  Pin,
  PinOff,
  Play,
  Power,
  QrCode,
  Settings,
  ShieldAlert,
  SlidersHorizontal,
  Square,
  Target,
  Upload,
  X,
} from 'lucide-react';
import type {
  HubSnapshot,
  LiveAgentSession,
  NotificationItem,
  ScreenChatMessage,
  SyncedScreenshotItem,
  TransferFileItem,
} from '../shared/types';
import { AgentLiveCard } from './components/AgentLiveCard';
import { AiTokenCard } from './components/AiTokenCard';
import { AskScreenPanel } from './components/AskScreenPanel';
import { BubobAvatar, CompanionMood } from './components/BubobAvatar';
import { ClipboardPanel } from './components/ClipboardPanel';
import { CodingCard } from './components/CodingCard';
import { MediaCard } from './components/MediaCard';
import { MeetingsPanel } from './components/MeetingsPanel';
import { PairingPanel } from './components/PairingPanel';
import { PomodoroBar } from './components/PomodoroBar';
import { SettingsPanel } from './components/SettingsPanel';
import { ShelfPanel } from './components/ShelfPanel';
import { ToolsPanel } from './components/ToolsPanel';
import { WidgetsPanel } from './components/WidgetsPanel';
import { formatClock, formatShortHours } from './utils/format';
import { playApprovalPing, playCompletionChime } from './utils/sound';

type IslandView = 'pulse' | 'brief' | 'widgets' | 'clip' | 'shelf' | 'tools' | 'ask' | 'pair' | 'settings';

const FALLBACK_SNAPSHOT: HubSnapshot = {
  pcName: 'Windows PC',
  connectedPhones: 0,
  telemetry: {
    cpuPercent: 0,
    ramPercent: 0,
    ramUsedGb: 0,
    ramTotalGb: 16,
    diskPercent: 0,
    diskUsedGb: 0,
    diskTotalGb: 512,
    hasBattery: true,
    batteryPercent: 100,
    isCharging: true,
    netDownKbps: 0,
    netUpKbps: 0,
    hostname: 'PC',
    uptimeSec: 0,
    timestamp: Date.now(),
  },
  topProcesses: [],
  coding: {
    isCodingNow: false,
    isIdle: false,
    activeApp: null,
    activeProject: null,
    activeWindowTitle: '',
    todaySeconds: 0,
    weekSeconds: 0,
    streakDays: 0,
    byAppToday: {},
    byProjectToday: {},
    last7Days: [],
  },
  ai: {
    todayTokens: 0,
    todayInputTokens: 0,
    todayOutputTokens: 0,
    todayCostUsd: 0,
    monthTokens: 0,
    monthCostUsd: 0,
    sources: [],
    recentEntries: [],
    antigravityQuota: {
      windowHours: 5,
      limitTokens: 2_000_000,
      usedWindowTokens: 0,
      remainingTokens: 2_000_000,
      remainingPercent: 100,
      resetAt: null,
      sessionsInWindow: 0,
      calibrated: false,
      activeModel: 'Antigravity',
    },
    lastUpdated: Date.now(),
  },
  agents: [],
  pendingApprovals: [],
  pomodoro: {
    phase: 'focus',
    running: false,
    remainingSec: 1500,
    totalSec: 1500,
    completedFocusCycles: 0,
    focusMinutes: 25,
    shortBreakMinutes: 5,
    longBreakMinutes: 15,
  },
  audio: { available: false, masterVolume: 50, masterMuted: false, deviceName: 'Speakers', apps: [] },
  audioDevices: { outputs: [], inputs: [] },
  waveOutDevices: [],
  mic: {
    available: false,
    muted: false,
    volume: 100,
    deviceName: 'Microphone',
    inUse: false,
    activeApps: [],
    callStartedAt: null,
  },
  voiceIntercom: {
    active: false,
    speakerName: 'Phone Mic',
    level: 0,
    gain: 1.0,
    deviceIndex: -1,
    startedAt: null,
    lastTranscript: '',
  },
  systemQuick: {
    powerMode: 'balanced',
    nightLight: false,
    obsRunning: false,
    isFullscreen: false,
    fullscreenApp: null,
    focusAssist: false,
    timestamp: Date.now(),
  },
  brightness: { supported: false, method: 'none', brightness: 100 },
  media: {
    active: false,
    isSpotify: false,
    sourceApp: '',
    title: '',
    artist: '',
    album: '',
    status: 'stopped',
    positionSec: 0,
    durationSec: 0,
    thumbnailDataUrl: null,
    timestamp: Date.now(),
  },
  lyrics: {
    trackKey: '',
    synced: false,
    lines: [],
    plainLyrics: '',
    activeLineIndex: -1,
    activeLineText: '',
    nextLineText: '',
    source: 'none',
  },
  files: [],
  screenshots: [],
  standbyActive: false,
  dropDir: '',
  clipboard: { items: [], snippets: [] },
  reminders: [],
  notifications: [],
  calendarEvents: [],
  customTiles: [],
  meetings: [],
  memoryStats: { totalDocs: 0, lastIndexedAt: 0, recentTopics: [] },
  widgets: {
    todos: [],
    quickNote: '',
    weather: null,
    worldClocks: [],
    siteMonitors: [],
    currency: { base: 'USD', rates: { USD: 1, IDR: 16250 }, updatedAt: 0 },
    photos: [],
    screenTimeSecToday: 0,
    overlayEnabled: false,
    overlayWidgets: ['clock', 'stats'],
  },
  webDrawerBookmarks: [],
  lastColorPick: null,
  monev: {
    connected: false,
    todayDate: '',
    submittedToday: false,
    lastSubmittedDate: null,
    reminderEnabled: true,
    todayReminderTime: '17:00',
    autoFallbackEnabled: true,
    autoFallbackTime: '17:30',
    autoFallbackAutoSubmit: true,
    lastReport: null,
    lastUpdated: 0,
  },
  shutdownTimer: { active: false, action: null, executeAt: null, remainingSec: 0 },
  shortcuts: [],
  allowArbitraryTerminal: false,
  autoRetract: true,
  hiddenUntilHover: false,
  dwellHoverMs: 160,
  islandShape: 'notch',
  glassPreset: 'liquid-glass',
  albumTint: true,
  mediaProgressStyle: 'sleek',
  visualizerStyle: 'rounded',
  showLyrics: true,
  gameStripEnabled: true,
  useMascot: true,
  completionSound: true,
  brand: {
    appName: 'Bubob',
    tagline: 'Glass Notch · AI Monitor · Phone Deck',
    customLogoUrl: null,
  },
};

export default function App() {
  const [snapshot, setSnapshot] = useState<HubSnapshot>(FALLBACK_SNAPSHOT);
  const [expanded, setExpanded] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [retracted, setRetracted] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [incomingToast, setIncomingToast] = useState<TransferFileItem | null>(null);
  const [incomingShotToast, setIncomingShotToast] = useState<SyncedScreenshotItem | null>(null);
  const [agentDoneToast, setAgentDoneToast] = useState<LiveAgentSession | null>(null);
  const [notifToast, setNotifToast] = useState<NotificationItem | null>(null);
  const [view, setView] = useState<IslandView>('pulse');
  const [alwaysOnTop, setAlwaysOnTop] = useState(true);
  const [morphKey, setMorphKey] = useState(0);
  const [chatMessages, setChatMessages] = useState<ScreenChatMessage[]>([]);
  const [overrideMood, setOverrideMood] = useState<CompanionMood | null>(null);

  // Screen recording with audio state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordingStreamRef = useRef<MediaStream | null>(null);
  const recordingTickRef = useRef<number | null>(null);

  const draggingRef = useRef(false);
  const lastPosRef = useRef({ x: 0, y: 0 });
  const retractTimerRef = useRef<number | null>(null);
  const dwellTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const shotToastTimerRef = useRef<number | null>(null);
  const agentToastTimerRef = useRef<number | null>(null);
  const notifToastTimerRef = useRef<number | null>(null);
  const pokeTimesRef = useRef<number[]>([]);
  const moodTimerRef = useRef<number | null>(null);
  const prevApprovalCountRef = useRef(0);
  const soundEnabledRef = useRef(true);

  useEffect(() => {
    soundEnabledRef.current = snapshot.completionSound;
  }, [snapshot.completionSound]);

  useEffect(() => {
    if (!window.bubob) return;
    void window.bubob.getSnapshot().then(setSnapshot);
    void window.bubob.getSettings().then((s) => setAlwaysOnTop(s.alwaysOnTop));
    const unsubSnap = window.bubob.onSnapshot(setSnapshot);
    const unsubFile = window.bubob.onIncomingFile((file) => {
      setIncomingToast(file);
      setRetracted(false);
      triggerTempMood('happy', 3200);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => setIncomingToast(null), 5500);
    });
    const unsubAgentDone = window.bubob.onAgentCompleted((session) => {
      setAgentDoneToast(session);
      setRetracted(false);
      triggerTempMood('happy', 4500);
      if (soundEnabledRef.current) playCompletionChime();
      if (agentToastTimerRef.current) window.clearTimeout(agentToastTimerRef.current);
      agentToastTimerRef.current = window.setTimeout(() => setAgentDoneToast(null), 6500);
    });
    const unsubNotif = window.bubob.onNotificationAlert((notif) => {
      setNotifToast(notif);
      setRetracted(false);
      if (notif.source === 'reminder' && soundEnabledRef.current) playApprovalPing();
      if (notifToastTimerRef.current) window.clearTimeout(notifToastTimerRef.current);
      notifToastTimerRef.current = window.setTimeout(() => setNotifToast(null), 6000);
    });
    const unsubShot = window.bubob.onIncomingScreenshot((shot) => {
      setIncomingShotToast(shot);
      setRetracted(false);
      triggerTempMood('happy', 3000);
      if (shotToastTimerRef.current) window.clearTimeout(shotToastTimerRef.current);
      shotToastTimerRef.current = window.setTimeout(() => setIncomingShotToast(null), 6500);
    });
    const unsubAsk = window.bubob.onOpenAskScreen(() => {
      setView('ask');
      setExpanded(true);
      setRetracted(false);
      setMorphKey((k) => k + 1);
    });
    return () => {
      unsubSnap();
      unsubFile();
      unsubAgentDone();
      unsubNotif();
      unsubShot();
      unsubAsk();
    };
  }, []);

  // Alert immediately on new In-Island Approval
  useEffect(() => {
    const count = snapshot.pendingApprovals.length;
    if (count > prevApprovalCountRef.current) {
      setRetracted(false);
      setView('pulse');
      setExpanded(true);
      triggerTempMood('curious', 5000);
      if (soundEnabledRef.current) playApprovalPing();
    }
    prevApprovalCountRef.current = count;
  }, [snapshot.pendingApprovals.length]);

  // Auto-retract when idle (unless active call, phone voice intercom, recording, approval, toast, or expanded)
  useEffect(() => {
    if (retractTimerRef.current) {
      window.clearTimeout(retractTimerRef.current);
      retractTimerRef.current = null;
    }

    const shouldStayVisible =
      !snapshot.autoRetract ||
      expanded ||
      hovered ||
      dragOver ||
      incomingToast !== null ||
      incomingShotToast !== null ||
      agentDoneToast !== null ||
      notifToast !== null ||
      isRecording ||
      snapshot.voiceIntercom.active ||
      snapshot.pendingApprovals.length > 0 ||
      snapshot.shutdownTimer.active;

    if (shouldStayVisible) {
      setRetracted(false);
      return;
    }

    retractTimerRef.current = window.setTimeout(() => {
      setRetracted(true);
    }, 3000);

    return () => {
      if (retractTimerRef.current) window.clearTimeout(retractTimerRef.current);
    };
  }, [
    snapshot.autoRetract,
    expanded,
    hovered,
    dragOver,
    incomingToast,
    incomingShotToast,
    agentDoneToast,
    notifToast,
    isRecording,
    snapshot.voiceIntercom.active,
    snapshot.pendingApprovals.length,
    snapshot.shutdownTimer.active,
  ]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!draggingRef.current) return;
      const dx = e.screenX - lastPosRef.current.x;
      const dy = e.screenY - lastPosRef.current.y;
      if (dx !== 0 || dy !== 0) {
        lastPosRef.current = { x: e.screenX, y: e.screenY };
        window.bubob?.startWindowDrag(dx, dy);
      }
    };
    const onUp = () => {
      draggingRef.current = false;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  // Screen Recording with Audio
  const startScreenRecording = async () => {
    if (isRecording || !window.bubob) return;
    try {
      const sourceId = await window.bubob.getScreenCaptureSourceId();
      if (!sourceId) return;
      const constraints: MediaStreamConstraints = {
        audio: {
          // @ts-expect-error Electron desktopCapturer constraint
          mandatory: { chromeMediaSource: 'desktop' },
        },
        video: {
          // @ts-expect-error Electron desktopCapturer constraint
          mandatory: {
            chromeMediaSource: 'desktop',
            chromeMediaSourceId: sourceId,
            maxWidth: 1920,
            maxHeight: 1080,
            maxFrameRate: 30,
          },
        },
      };
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia(constraints);
      } catch {
        // Fallback to video-only if system loopback audio is denied
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: constraints.video,
        });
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
        const ab = await blob.arrayBuffer();
        await window.bubob?.saveRecordingBuffer(ab, 'webm');
        recordingStreamRef.current?.getTracks().forEach((t) => t.stop());
        recordingStreamRef.current = null;
        setIsRecording(false);
        setRecordingSec(0);
        if (recordingTickRef.current) window.clearInterval(recordingTickRef.current);
      };

      rec.start(1000);
      setIsRecording(true);
      setRecordingSec(0);
      recordingTickRef.current = window.setInterval(() => {
        setRecordingSec((s) => s + 1);
      }, 1000);
    } catch {
      setIsRecording(false);
    }
  };

  const stopScreenRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const triggerTempMood = (mood: CompanionMood, durationMs = 2600) => {
    setOverrideMood(mood);
    if (moodTimerRef.current) window.clearTimeout(moodTimerRef.current);
    moodTimerRef.current = window.setTimeout(() => setOverrideMood(null), durationMs);
  };

  const handlePokeMascot = (e: React.MouseEvent) => {
    e.stopPropagation();
    const now = Date.now();
    pokeTimesRef.current = [...pokeTimesRef.current.filter((t) => now - t < 2500), now];
    const count = pokeTimesRef.current.length;
    if (count >= 5) {
      pokeTimesRef.current = [];
      triggerTempMood('dizzy', 3600);
    } else if (count === 3) {
      triggerTempMood('in_love', 2200);
    } else {
      triggerTempMood('wink', 1600);
    }
  };

  const toggleExpand = () => {
    setExpanded((prev) => !prev);
    setRetracted(false);
    setMorphKey((k) => k + 1);
  };

  const openView = (next: IslandView) => {
    setView(next);
    if (!expanded) {
      setExpanded(true);
      setRetracted(false);
      setMorphKey((k) => k + 1);
    }
  };

  const handleTogglePin = async () => {
    const next = !alwaysOnTop;
    setAlwaysOnTop(next);
    await window.bubob?.setAlwaysOnTop(next);
  };

  const handleAskScreen = async (question: string, includeScreen: boolean) => {
    const userMsg: ScreenChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: question,
      withScreen: includeScreen,
      timestamp: Date.now(),
    };
    setChatMessages((prev) => [...prev, userMsg]);
    triggerTempMood('curious', 4000);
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
        triggerTempMood('happy', 2500);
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
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!dragOver) {
      setDragOver(true);
      setRetracted(false);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setDragOver(false);
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
    const dropped = Array.from(e.dataTransfer.files);
    if (dropped.length === 0 || !window.bubob) return;
    const paths = dropped
      .map((f) => {
        try {
          return window.bubob!.getPathForFile(f);
        } catch {
          return '';
        }
      })
      .filter(Boolean);
    if (paths.length > 0) {
      await window.bubob.shareFilePaths(paths);
      openView('shelf');
    }
  };

  const isPlayingMedia = snapshot.media.active && snapshot.media.status === 'playing';
  const workingAgent = snapshot.agents.find((a) => a.status === 'working');
  const isNotchShape = snapshot.islandShape === 'notch';
  const showGameStrip =
    !expanded &&
    snapshot.gameStripEnabled &&
    snapshot.systemQuick.isFullscreen &&
    !hovered;

  const isActiveMotion =
    Boolean(workingAgent) ||
    snapshot.coding.isCodingNow ||
    snapshot.pomodoro.running ||
    isPlayingMedia ||
    snapshot.voiceIntercom.active ||
    isRecording ||
    snapshot.connectedPhones > 0 ||
    snapshot.pendingApprovals.length > 0;

  const liveMood: CompanionMood =
    overrideMood ??
    (snapshot.pendingApprovals.length > 0 || view === 'ask'
      ? 'curious'
      : workingAgent || snapshot.coding.isCodingNow || snapshot.pomodoro.running
        ? 'focused'
        : isPlayingMedia
          ? 'in_love'
          : hovered
            ? 'wink'
            : 'happy');

  const firstApproval = snapshot.pendingApprovals[0];
  const glassClass = `glass-${snapshot.glassPreset}`;

  const notchCornerFill =
    snapshot.glassPreset === 'obsidian'
      ? '#08080a'
      : snapshot.glassPreset === 'acrylic'
        ? 'rgba(19, 19, 22, 0.95)'
        : 'rgba(12, 12, 14, 0.94)';

  const handleMouseEnter = () => {
    window.bubob?.setIgnoreMouseEvents(false);
    if (dwellTimerRef.current) window.clearTimeout(dwellTimerRef.current);
    const dwell = snapshot.dwellHoverMs ?? 0;
    if (dwell > 0 && retracted) {
      dwellTimerRef.current = window.setTimeout(() => {
        setHovered(true);
        setRetracted(false);
      }, dwell);
    } else {
      setHovered(true);
      setRetracted(false);
    }
  };

  const handleMouseLeave = () => {
    if (dwellTimerRef.current) {
      window.clearTimeout(dwellTimerRef.current);
      dwellTimerRef.current = null;
    }
    setHovered(false);
    if (!draggingRef.current) {
      window.bubob?.setIgnoreMouseEvents(true);
    }
  };

  const shapeClasses = expanded
    ? isNotchShape
      ? 'w-[464px] max-h-[672px] rounded-b-[20px] rounded-t-none border-t-0'
      : 'w-[464px] max-h-[664px] rounded-[20px]'
    : showGameStrip
      ? 'w-[336px] max-h-[28px] rounded-b-[12px] rounded-t-none border-t-0'
      : retracted
        ? snapshot.hiddenUntilHover
          ? 'w-[120px] max-h-[6px] rounded-b-full rounded-t-none border-t-0 opacity-20 hover:opacity-100'
          : 'w-[160px] max-h-[18px] rounded-b-[12px] rounded-t-none border-t-0'
        : isNotchShape
          ? 'w-[400px] max-h-[44px] rounded-b-[16px] rounded-t-none border-t-0'
          : 'w-[400px] max-h-[44px] rounded-full';

  const navItems: Array<{ id: IslandView; title: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'pulse', title: 'Pulse', icon: <Activity className="w-4 h-4" strokeWidth={1.5} /> },
    { id: 'brief', title: 'Brief & Notes', icon: <FileText className="w-4 h-4" strokeWidth={1.5} />, badge: snapshot.meetings.length || undefined },
    { id: 'widgets', title: 'Widgets', icon: <LayoutGrid className="w-4 h-4" strokeWidth={1.5} /> },
    { id: 'clip', title: 'Clipboard', icon: <ClipboardList className="w-4 h-4" strokeWidth={1.5} /> },
    { id: 'shelf', title: 'File Shelf', icon: <ArrowDownUp className="w-4 h-4" strokeWidth={1.5} />, badge: snapshot.files.length || undefined },
    { id: 'tools', title: 'Tools & Controls', icon: <SlidersHorizontal className="w-4 h-4" strokeWidth={1.5} />, badge: snapshot.notifications.length || undefined },
  ];

  const agRemPct = snapshot.ai.antigravityQuota?.remainingPercent ?? 100;

  return (
    <div className="w-full h-full flex justify-center items-start pointer-events-none">
      <div
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={(e) => void handleDrop(e)}
        className={`pointer-events-auto flex items-start ${
          isNotchShape || retracted || showGameStrip ? 'pt-0' : 'pt-2'
        }`}
      >
        {/* Left Concave Notch Ear */}
        {isNotchShape && !retracted && !showGameStrip && (
          <svg width="12" height="12" viewBox="0 0 12 12" className="notch-ear shrink-0 -mr-px pointer-events-none">
            <path d="M0 0 H12 V12 A12 12 0 0 0 0 0 Z" fill={notchCornerFill} />
          </svg>
        )}

        <div
          className={`glass-shell ${glassClass} relative overflow-hidden ${shapeClasses} ${
            dragOver || snapshot.pendingApprovals.length > 0
              ? 'border-orange-500/70'
              : snapshot.voiceIntercom.active || isRecording
                ? 'border-red-500/60'
                : ''
          }`}
        >
          {/* Real internal blurred ambient refraction layer for inner frosted cards */}
          {snapshot.albumTint && snapshot.media.active && snapshot.media.thumbnailDataUrl && !retracted && !showGameStrip && (
            <img
              src={snapshot.media.thumbnailDataUrl}
              alt=""
              aria-hidden="true"
              className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover opacity-[0.14] blur-2xl scale-125 saturate-125"
            />
          )}

          {/* DRAG & DROP OVERLAY */}
          {dragOver && (
            <div className="absolute inset-0 z-30 bg-zinc-950/92 flex items-center justify-center gap-2 text-xs font-medium text-zinc-100">
              <Upload className="w-4 h-4 text-orange-400" strokeWidth={1.5} />
              <span>Drop files onto Bubob Shelf</span>
            </div>
          )}

          {/* GAME STRIP MODE OVER FULLSCREEN APPS */}
          {showGameStrip ? (
            <div
              onClick={toggleExpand}
              className="relative z-10 h-[28px] px-3 flex items-center justify-between gap-3 text-[11px] font-mono-num text-zinc-200 cursor-pointer"
            >
              <span className="text-orange-400 truncate max-w-[90px]">
                {snapshot.systemQuick.fullscreenApp || 'Game'}
              </span>
              <span>CPU {Math.round(snapshot.telemetry.cpuPercent)}%</span>
              <span>RAM {snapshot.telemetry.ramUsedGb.toFixed(1)}G</span>
              <span>↓{Math.round(snapshot.telemetry.netDownKbps)}K</span>
              {snapshot.telemetry.hasBattery && <span>{snapshot.telemetry.batteryPercent}%</span>}
            </div>
          ) : !expanded && retracted ? (
            /* STATE 1: RETRACTED TOP-EDGE NOTCH */
            <div
              onClick={toggleExpand}
              className="relative z-10 h-[18px] px-3 flex items-center justify-center gap-2 cursor-pointer"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  snapshot.mic.inUse
                    ? 'bg-emerald-400'
                    : isActiveMotion
                      ? 'bg-orange-500'
                      : 'bg-zinc-600'
                }`}
              />
              {isPlayingMedia ? (
                <span className="inline-flex items-end gap-[2px] h-2">
                  <span className="w-[2px] h-full bg-orange-400 eq-bar-1" />
                  <span className="w-[2px] h-full bg-orange-400 eq-bar-2" />
                  <span className="w-[2px] h-full bg-orange-400 eq-bar-3" />
                </span>
              ) : workingAgent ? (
                <span className="text-[10px] font-mono-num text-zinc-300 tracking-tight">
                  {workingAgent.label.toLowerCase()}
                </span>
              ) : (
                <span className="w-8 h-[2px] rounded-full bg-white/18" />
              )}
              {snapshot.connectedPhones > 0 && (
                <span className="w-1 h-1 rounded-full bg-zinc-400" />
              )}
            </div>
          ) : !expanded ? (
            /* STATE 2: COMPACT NOTCH / ISLAND PILL */
            <div
              onClick={toggleExpand}
              className="relative z-10 h-[44px] px-4 flex items-center justify-between gap-2.5 cursor-pointer"
            >
              {snapshot.voiceIntercom.active ? (
                <div className="w-full flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <BubobAvatar
                      mood="happy"
                      size={24}
                      active
                      speakingLevel={Math.max(0.25, snapshot.voiceIntercom.level)}
                      useMascot={snapshot.useMascot}
                    />
                    <span className="text-xs font-medium text-red-200 truncate">
                      {snapshot.voiceIntercom.speakerName} speaking
                    </span>
                    <div className="w-16 h-1.5 rounded-full bg-white/10 overflow-hidden shrink-0">
                      <div
                        style={{ width: `${Math.min(100, Math.round(snapshot.voiceIntercom.level * 100))}%` }}
                        className="h-full bg-red-400 rounded-full"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void window.bubob?.stopVoiceIntercom();
                    }}
                    className="rounded-md px-2 py-0.5 text-[11px] bg-red-500/20 text-red-200 border border-red-400/35 shrink-0"
                  >
                    Stop
                  </button>
                </div>
              ) : firstApproval ? (
                <div className="w-full flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <ShieldAlert className="w-3.5 h-3.5 text-orange-400 shrink-0" strokeWidth={1.5} />
                    <span className="text-xs text-zinc-100 truncate font-medium">{firstApproval.title}</span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void window.bubob?.resolveApproval(firstApproval.id, 'allow');
                      }}
                      className="rounded-md px-2 py-0.5 text-[11px] bg-zinc-100 text-zinc-950 font-medium"
                    >
                      Allow
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void window.bubob?.resolveApproval(firstApproval.id, 'deny');
                      }}
                      className="rounded-md px-2 py-0.5 text-[11px] bg-red-500/20 text-red-200"
                    >
                      Deny
                    </button>
                  </div>
                </div>
              ) : isRecording ? (
                <div className="w-full flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-red-400" />
                    <span className="text-xs font-mono-num text-zinc-100">REC {formatClock(recordingSec)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      stopScreenRecording();
                    }}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] bg-red-500/20 text-red-200 border border-red-400/35"
                  >
                    <Square className="w-2.5 h-2.5 fill-current" /> Stop
                  </button>
                </div>
              ) : notifToast ? (
                <div className="w-full flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Bell className="w-3.5 h-3.5 text-orange-400 shrink-0" strokeWidth={1.5} />
                    <span className="text-xs text-zinc-100 truncate">
                      {notifToast.title}
                      {notifToast.body ? ` · ${notifToast.body}` : ''}
                    </span>
                  </div>
                  {notifToast.reminderId ? (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void window.bubob?.snoozeReminder(notifToast.reminderId!, 10);
                          setNotifToast(null);
                        }}
                        className="rounded px-1.5 py-0.5 text-[10px] bg-white/10 text-zinc-200"
                      >
                        +10m
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void window.bubob?.completeReminder(notifToast.reminderId!);
                          setNotifToast(null);
                        }}
                        className="rounded px-1.5 py-0.5 text-[10px] bg-zinc-100 text-zinc-950 font-medium"
                      >
                        Done
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setNotifToast(null);
                      }}
                      className="p-0.5 text-zinc-400 hover:text-zinc-100"
                    >
                      <X className="w-3.5 h-3.5" strokeWidth={1.5} />
                    </button>
                  )}
                </div>
              ) : agentDoneToast ? (
                <div className="w-full flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <BubobAvatar mood="happy" size={22} active useMascot={snapshot.useMascot} />
                    <span className="text-xs text-zinc-100 truncate">
                      <span className="font-medium">{agentDoneToast.label}</span> finished
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[10px] font-mono-num text-emerald-400 shrink-0">
                    <Check className="w-3 h-3" strokeWidth={1.75} /> done
                  </span>
                </div>
              ) : incomingShotToast ? (
                <div
                  onClick={(e) => {
                    e.stopPropagation();
                    openView('shelf');
                    setIncomingShotToast(null);
                  }}
                  className="w-full flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {incomingShotToast.thumbnailDataUrl && (
                      <img
                        src={incomingShotToast.thumbnailDataUrl}
                        alt="Phone screenshot"
                        className="w-7 h-7 rounded object-cover border border-white/20 shrink-0"
                      />
                    )}
                    <span className="text-xs text-zinc-100 truncate">
                      Phone SS · <span className="font-mono-num text-orange-400">Ctrl+V ready</span>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void window.bubob?.openFile(incomingShotToast.filePath);
                      setIncomingShotToast(null);
                    }}
                    className="rounded-md px-2 py-0.5 text-[11px] bg-zinc-100 text-zinc-950 font-medium shrink-0"
                  >
                    Open
                  </button>
                </div>
              ) : incomingToast ? (
                <div
                  onClick={(e) => {
                    e.stopPropagation();
                    openView('shelf');
                    setIncomingToast(null);
                  }}
                  className="w-full flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <ArrowDownUp className="w-3.5 h-3.5 text-orange-400 shrink-0" strokeWidth={1.5} />
                    <span className="text-xs text-zinc-100 truncate">
                      Received <span className="font-medium">{incomingToast.name}</span>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void window.bubob?.openFile(incomingToast.localPath);
                      setIncomingToast(null);
                    }}
                    className="rounded-md px-2 py-0.5 text-[11px] bg-zinc-100 text-zinc-950 font-medium shrink-0"
                  >
                    Open
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-2 min-w-0">
                    <BubobAvatar
                      mood={liveMood}
                      size={24}
                      active={isActiveMotion}
                      playingMusic={isPlayingMedia}
                      useMascot={snapshot.useMascot}
                      customLogoUrl={snapshot.brand.customLogoUrl}
                      morphKey={morphKey}
                      onPoke={handlePokeMascot}
                    />

                    {workingAgent ? (
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-orange-500 bubob-led-breathe shrink-0" />
                        <span className="text-xs font-medium text-zinc-100 truncate max-w-[140px]">
                          {workingAgent.label}
                        </span>
                      </div>
                    ) : isPlayingMedia ? (
                      <div className="flex items-center gap-1.5 min-w-0">
                        {snapshot.media.thumbnailDataUrl && (
                          <img
                            src={snapshot.media.thumbnailDataUrl}
                            alt={snapshot.media.title}
                            className="w-5 h-5 rounded object-cover border border-white/15 shrink-0"
                          />
                        )}
                        <span className="inline-flex items-end gap-[2px] h-2.5 shrink-0">
                          <span className="w-[2px] h-full bg-orange-400 eq-bar-1" />
                          <span className="w-[2px] h-full bg-orange-400 eq-bar-2" />
                          <span className="w-[2px] h-full bg-orange-400 eq-bar-3" />
                        </span>
                        <span className="text-xs text-zinc-100 truncate max-w-[130px]">
                          {snapshot.showLyrics && snapshot.lyrics.activeLineText
                            ? snapshot.lyrics.activeLineText
                            : snapshot.media.title}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void window.bubob?.mediaControl('play_pause');
                          }}
                          className="p-1 rounded-full hover:bg-white/10 text-zinc-200"
                        >
                          {snapshot.media.status === 'playing' ? (
                            <Pause className="w-3 h-3 fill-current" />
                          ) : (
                            <Play className="w-3 h-3 fill-current" />
                          )}
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 min-w-0 font-mono-num">
                        <Code2 className="w-3.5 h-3.5 text-zinc-400 shrink-0" strokeWidth={1.5} />
                        <span className="text-xs font-medium text-zinc-100">
                          {formatShortHours(snapshot.coding.todaySeconds)}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0 font-mono-num">
                    {snapshot.mic.inUse && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void window.bubob?.toggleMicMute();
                        }}
                        title="Toggle mic mute (Ctrl+Alt+M)"
                        className={`p-1 rounded ${
                          snapshot.mic.muted ? 'text-red-400' : 'text-emerald-400'
                        }`}
                      >
                        {snapshot.mic.muted ? (
                          <MicOff className="w-3 h-3" strokeWidth={1.5} />
                        ) : (
                          <Mic className="w-3 h-3" strokeWidth={1.5} />
                        )}
                      </button>
                    )}

                    {snapshot.shutdownTimer.active ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-red-300">
                        <Power className="w-3 h-3" strokeWidth={1.5} />
                        {formatClock(snapshot.shutdownTimer.remainingSec)}
                      </span>
                    ) : snapshot.pomodoro.running ? (
                      <span className="text-[11px] text-orange-400">
                        {formatClock(snapshot.pomodoro.remainingSec)}
                      </span>
                    ) : null}

                    <span
                      title={`Antigravity quota remaining (${agRemPct}%)`}
                      className="inline-flex items-center gap-1 text-[11px] text-zinc-300 border-l border-white/10 pl-2"
                    >
                      <Gauge className={`w-3 h-3 ${agRemPct <= 20 ? 'text-red-400' : 'text-orange-400'}`} strokeWidth={1.5} />
                      {agRemPct}%
                    </span>

                    {snapshot.connectedPhones > 0 && (
                      <span
                        title={`${snapshot.connectedPhones} phone linked`}
                        className="w-1.5 h-1.5 rounded-full bg-emerald-400"
                      />
                    )}
                  </div>
                </>
              )}
            </div>
          ) : (
            /* STATE 3: EXPANDED GLASS NOTCH / ISLAND */
            <div className="relative z-10 flex flex-col max-h-[664px]">
              {/* Top Header Bar */}
              <div className="px-4 py-3 flex items-center justify-between gap-2 border-b border-white/[0.08]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <BubobAvatar
                    mood={liveMood}
                    size={28}
                    active={isActiveMotion}
                    playingMusic={isPlayingMedia}
                    speakingLevel={snapshot.voiceIntercom.active ? Math.max(0.2, snapshot.voiceIntercom.level) : 0}
                    useMascot={snapshot.useMascot}
                    customLogoUrl={snapshot.brand.customLogoUrl}
                    morphKey={morphKey}
                    onPoke={handlePokeMascot}
                  />
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-[13px] font-medium text-zinc-100 truncate">
                      {snapshot.brand.appName}
                    </span>
                    <span
                      title={
                        snapshot.voiceIntercom.active
                          ? 'Voice live'
                          : snapshot.connectedPhones > 0
                            ? `${snapshot.connectedPhones} phone connected`
                            : snapshot.pcName
                      }
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        snapshot.voiceIntercom.active
                          ? 'bg-red-400 bubob-led-breathe'
                          : snapshot.connectedPhones > 0
                            ? 'bg-emerald-400'
                            : 'bg-zinc-600'
                      }`}
                    />
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void window.bubob?.setStandbyMode()}
                    title="Bubob Standby Lock Display (Ctrl+Alt+L)"
                    className={`p-1.5 rounded-lg transition-colors ${
                      snapshot.standbyActive
                        ? 'bg-orange-500/20 text-orange-300'
                        : 'text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-100'
                    }`}
                  >
                    <Monitor className="w-3.5 h-3.5" strokeWidth={1.5} />
                  </button>
                  <button
                    type="button"
                    onClick={() => openView(view === 'ask' ? 'pulse' : 'ask')}
                    title="Ask Screen AI (Alt+Shift+N)"
                    className={`p-1.5 rounded-lg transition-colors ${
                      view === 'ask'
                        ? 'bg-zinc-100 text-zinc-950'
                        : 'text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-100'
                    }`}
                  >
                    <MessageSquare className="w-3.5 h-3.5" strokeWidth={1.5} />
                  </button>
                  <button
                    type="button"
                    onClick={() => openView(view === 'pair' ? 'pulse' : 'pair')}
                    title="Phone Deck & QR"
                    className={`p-1.5 rounded-lg transition-colors ${
                      view === 'pair'
                        ? 'bg-zinc-100 text-zinc-950'
                        : 'text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-100'
                    }`}
                  >
                    <QrCode className="w-3.5 h-3.5" strokeWidth={1.5} />
                  </button>
                  <button
                    type="button"
                    onClick={() => void window.bubob?.toggleMicMute()}
                    title="Global Mic Mute (Ctrl+Alt+M)"
                    className={`p-1.5 rounded-lg transition-colors ${
                      snapshot.mic.muted
                        ? 'bg-red-500/20 text-red-300'
                        : snapshot.mic.inUse
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-100'
                    }`}
                  >
                    {snapshot.mic.muted ? (
                      <MicOff className="w-3.5 h-3.5" strokeWidth={1.5} />
                    ) : (
                      <Mic className="w-3.5 h-3.5" strokeWidth={1.5} />
                    )}
                  </button>
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      draggingRef.current = true;
                      lastPosRef.current = { x: e.screenX, y: e.screenY };
                    }}
                    title="Drag"
                    className="p-1.5 rounded-lg hover:bg-white/[0.08] text-zinc-400 hover:text-zinc-100 cursor-grab active:cursor-grabbing"
                  >
                    <GripHorizontal className="w-3.5 h-3.5" strokeWidth={1.5} />
                  </button>
                  <button
                    type="button"
                    onClick={() => void window.bubob?.snapToTopCenter()}
                    title="Snap top center"
                    className="p-1.5 rounded-lg hover:bg-white/[0.08] text-zinc-400 hover:text-zinc-100"
                  >
                    <Target className="w-3.5 h-3.5" strokeWidth={1.5} />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleTogglePin()}
                    title={alwaysOnTop ? 'Unpin' : 'Pin on top'}
                    className={`p-1.5 rounded-lg transition-colors ${
                      alwaysOnTop
                        ? 'text-orange-400 bg-orange-500/12'
                        : 'text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-100'
                    }`}
                  >
                    {alwaysOnTop ? (
                      <Pin className="w-3.5 h-3.5" strokeWidth={1.5} />
                    ) : (
                      <PinOff className="w-3.5 h-3.5" strokeWidth={1.5} />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => openView(view === 'settings' ? 'pulse' : 'settings')}
                    title="Settings"
                    className={`p-1.5 rounded-lg transition-colors ${
                      view === 'settings'
                        ? 'bg-zinc-100 text-zinc-950'
                        : 'text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-100'
                    }`}
                  >
                    <Settings className="w-3.5 h-3.5" strokeWidth={1.5} />
                  </button>
                  <button
                    type="button"
                    onClick={toggleExpand}
                    title="Collapse"
                    className="p-1.5 rounded-lg border border-white/10 bg-white/[0.06] hover:bg-white/12 text-zinc-100"
                  >
                    <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </button>
                </div>
              </div>

              {/* Icon-Only Segmented Dock (zero text clutter, hover tooltips) */}
              <div className="px-4 py-1.5 flex items-center gap-1 border-b border-white/[0.08] bg-black/25">
                {navItems.map((item) => {
                  const active = view === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      title={item.title}
                      onClick={() => setView(item.id)}
                      className={`relative flex-1 h-8 flex items-center justify-center rounded-lg transition-colors ${
                        active
                          ? 'bg-white/[0.12] text-zinc-100 border border-white/[0.13]'
                          : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.05] border border-transparent'
                      }`}
                    >
                      {item.icon}
                      {item.badge ? (
                        <span className="absolute top-1 right-2.5 text-[9px] font-mono-num text-orange-400 leading-none">
                          {item.badge}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>

              {/* Live Phone Mic Intercom Banner when active */}
              {snapshot.voiceIntercom.active && (
                <div className="mx-4 mt-3 rounded-xl bg-red-500/14 border border-red-400/30 px-3 py-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Mic className="w-3.5 h-3.5 text-red-400 shrink-0" strokeWidth={1.5} />
                    <span className="text-xs text-red-100 truncate">
                      Live audio from {snapshot.voiceIntercom.speakerName}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void window.bubob?.stopVoiceIntercom()}
                    className="rounded-md bg-red-500/25 hover:bg-red-500/35 px-2 py-0.5 text-[11px] text-red-100"
                  >
                    Stop
                  </button>
                </div>
              )}

              {/* Custom Loopback API Live Tiles */}
              {snapshot.customTiles.length > 0 && view === 'pulse' && (
                <div className="px-4 pt-3 flex flex-wrap gap-1.5">
                  {snapshot.customTiles.map((tile) => (
                    <div
                      key={tile.id}
                      className="glass-card rounded-lg px-2.5 py-1 flex items-center gap-1.5 text-[11px]"
                    >
                      <span
                        style={{ backgroundColor: tile.color || '#f97316' }}
                        className="w-1.5 h-1.5 rounded-full"
                      />
                      <span className="text-zinc-400">{tile.label}</span>
                      <span className="font-mono-num text-zinc-100">{tile.value}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Main Scrollable Content */}
              <div key={view} className="px-4 overflow-y-auto island-scroll flex-1 panel-enter">
                {view === 'pulse' && (
                  <>
                    <AgentLiveCard
                      agents={snapshot.agents}
                      pendingApprovals={snapshot.pendingApprovals}
                      onResolveApproval={(id, decision) => void window.bubob?.resolveApproval(id, decision)}
                    />
                    <MediaCard
                      media={snapshot.media}
                      lyrics={snapshot.lyrics}
                      albumTint={snapshot.albumTint}
                      progressStyle={snapshot.mediaProgressStyle}
                      visualizerStyle={snapshot.visualizerStyle}
                      showLyrics={snapshot.showLyrics}
                      onControl={(act) => void window.bubob?.mediaControl(act)}
                    />
                    <CodingCard coding={snapshot.coding} />
                    <AiTokenCard
                      ai={snapshot.ai}
                      onRefresh={async () => {
                        await window.bubob?.refreshAiStats();
                      }}
                      onQuickLog={async (entry) => {
                        await window.bubob?.addManualAiLog(entry);
                      }}
                      onCalibrateQuota={async (opts) => {
                        await window.bubob?.calibrateAntigravityQuota(opts);
                      }}
                    />
                    <PomodoroBar
                      pomodoro={snapshot.pomodoro}
                      onAction={(act) => void window.bubob?.pomodoroAction(act)}
                    />

                    {/* Minimal Icon-First Telemetry Strip */}
                    <section className="py-2.5 grid grid-cols-4 gap-2 font-mono-num text-xs text-zinc-300">
                      <div className="flex items-center justify-center gap-1.5" title="CPU">
                        <Cpu className="w-3.5 h-3.5 text-zinc-500" strokeWidth={1.5} />
                        <span>{Math.round(snapshot.telemetry.cpuPercent)}%</span>
                      </div>
                      <div className="flex items-center justify-center gap-1.5" title="RAM">
                        <MemoryStick className="w-3.5 h-3.5 text-zinc-500" strokeWidth={1.5} />
                        <span>{snapshot.telemetry.ramUsedGb.toFixed(1)}G</span>
                      </div>
                      <div
                        className="flex items-center justify-center gap-1.5"
                        title={snapshot.telemetry.hasBattery ? 'Battery' : 'Disk'}
                      >
                        {snapshot.telemetry.hasBattery ? (
                          <BatteryCharging className="w-3.5 h-3.5 text-zinc-500" strokeWidth={1.5} />
                        ) : (
                          <HardDrive className="w-3.5 h-3.5 text-zinc-500" strokeWidth={1.5} />
                        )}
                        <span>
                          {snapshot.telemetry.hasBattery
                            ? `${snapshot.telemetry.batteryPercent}%`
                            : `${Math.round(snapshot.telemetry.diskPercent)}%`}
                        </span>
                      </div>
                      <div className="flex items-center justify-center gap-1" title="Network Down">
                        <ArrowDown className="w-3.5 h-3.5 text-zinc-500" strokeWidth={1.5} />
                        <span>{Math.round(snapshot.telemetry.netDownKbps)}K</span>
                      </div>
                    </section>
                  </>
                )}

                {view === 'brief' && (
                  <MeetingsPanel meetings={snapshot.meetings} memoryStats={snapshot.memoryStats} />
                )}
                {view === 'widgets' && <WidgetsPanel snapshot={snapshot} />}
                {view === 'clip' && <ClipboardPanel clipboard={snapshot.clipboard} />}
                {view === 'shelf' && (
                  <ShelfPanel
                    files={snapshot.files}
                    screenshots={snapshot.screenshots}
                    dropDir={snapshot.dropDir}
                  />
                )}
                {view === 'tools' && (
                  <ToolsPanel
                    snapshot={snapshot}
                    isRecording={isRecording}
                    recordingSec={recordingSec}
                    onStartRecording={() => void startScreenRecording()}
                    onStopRecording={stopScreenRecording}
                  />
                )}
                {view === 'ask' && (
                  <AskScreenPanel
                    messages={chatMessages}
                    onSend={handleAskScreen}
                    onClear={() => setChatMessages([])}
                  />
                )}
                {view === 'pair' && (
                  <PairingPanel
                    connectedPhones={snapshot.connectedPhones}
                    voiceIntercom={snapshot.voiceIntercom}
                  />
                )}
                {view === 'settings' && <SettingsPanel />}
              </div>
            </div>
          )}
        </div>

        {/* Right Concave Notch Ear */}
        {isNotchShape && !retracted && !showGameStrip && (
          <svg width="12" height="12" viewBox="0 0 12 12" className="notch-ear shrink-0 -ml-px pointer-events-none">
            <path d="M12 0 H0 V12 A12 12 0 0 1 12 0 Z" fill={notchCornerFill} />
          </svg>
        )}
      </div>
    </div>
  );
}

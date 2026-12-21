import {
  app,
  BrowserWindow,
  clipboard,
  desktopCapturer,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  powerMonitor,
  screen,
  shell,
  Tray,
  powerSaveBlocker,
} from 'electron';
import { spawn as spawnChild } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import QRCode from 'qrcode';
import {
  AgentCli,
  AppSettings,
  AudioDevicesState,
  AudioState,
  BrightnessState,
  ColorPickResult,
  ControlSection,
  HubSnapshot,
  HudEvent,
  MediaNowPlaying,
  MicState,
  PomodoroPhase,
  PowerAction,
  ProcessInfo,
  RecordingState,
  SystemQuickState,
  TelemetryData,
  TransferFileItem,
  VoiceIntercomState,
  WaveOutDevice,
  PrayerTimesState,
} from '../shared/types';
import { PRAYER_LABEL, prayerState } from '../shared/prayerTimes';
import { RELAY_SETUP_SQL, RelayService } from './services/relay/relayService';
import { cleanUrl } from '../shared/commandLogic';
import { CommandAction, CommandService, emptyRecycleBin, toggleDarkMode } from './services/commandService';
import { DownloadWatcher } from './services/downloadWatcher';
import { PortService } from './services/portService';
import { WingetService } from './services/wingetService';
import { TimerService, formatMinutes } from './services/timerService';
import { anonKeyProblem, normalizeRelayUrl } from './services/relay/relayCrypto';
import {
  diffAudioHud,
  diffBatteryHud,
  diffBrightnessHud,
  diffCapsLockHud,
  isHudAllowed,
  isPointInNotchHitRect,
  type NotchHitRect,
} from '../shared/hud';
import { RemoteApiServer, RemoteSystemAdapter } from './server/apiServer';
import { AuthService, getLanAddresses } from './server/auth';
import { AgentApprovalService } from './services/agentApprovalService';
import { AgentMonitorService } from './services/agentMonitorService';
import { AgentRunnerService, CLI_LABEL } from './services/agentRunnerService';
import { AiTokenTracker } from './services/aiTokenTracker';
import { AntigravityMemoryService } from './services/antigravityMemoryService';
import { WindowsAutoStartService } from './services/autoStartService';
import { ClipboardHistoryService } from './services/clipboardService';
import { CodingTracker } from './services/codingTracker';
import { FileExplorerService } from './services/fileExplorerService';
import { FileTransferService } from './services/fileTransferService';
import { buildTrackGenreKey, GenreLookupService } from './services/genreLookupService';
import { LyricsService } from './services/lyricsService';
import { MeetingNotesService } from './services/meetingService';
import { MonevBridgeService } from './services/monevBridgeService';
import { NotificationCenterService } from './services/notificationService';
import { PomodoroService } from './services/pomodoroService';
import { askVisionModel } from './services/screenChatService';
import { ScreenshotSyncService } from './services/screenshotSyncService';
import { ShutdownTimerService } from './services/shutdownTimer';
import { LocalStorageService } from './services/storage';
import { WakaTimeService } from './services/wakatimeService';
import { WidgetDataService } from './services/widgetDataService';
import { WinHelperBridge } from './services/winHelperBridge';

// Wide enough for the Horizontal Bento Home Notch (636px × 1.12 roomy scale + ears),
// and tight vertically (460px instead of 760px) to cut Windows DWM transparent compositing cost by ~40%.
const ISLAND_CANVAS_WIDTH = 740;
const ISLAND_CANVAS_HEIGHT = 460;

let mainWindow: BrowserWindow | null = null;
let mainWindowMouseIgnored = true;
let lastNotchHovered = false;
let notchHitRect: NotchHitRect = {
  width: 184,
  height: 32,
  topOffset: 0,
  scale: 1,
  interactive: true,
  trackEyes: true,
};
let latestClipboardSeq = 0;

function setMainWindowIgnoreMouse(ignore: boolean): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindowMouseIgnored === ignore) return;
  mainWindowMouseIgnored = ignore;
  // NEVER pass `{ forward: true }` on Windows: Electron implements `forward` via a global
  // `WH_MOUSE_LL` low-level mouse hook that stalls the OS cursor whenever the main thread is busy
  // and flickers the cursor icon across the transparent 740x460 canvas.
  mainWindow.setIgnoreMouseEvents(ignore);
}
let overlayWindow: BrowserWindow | null = null;
let standbyWindow: BrowserWindow | null = null;
let webDrawerWindow: BrowserWindow | null = null;
let controlWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let latestRecording: RecordingState = { active: false, startedAt: null };
let storage: LocalStorageService;
let settings: AppSettings;
let autoStartService: WindowsAutoStartService;
let winHelper: WinHelperBridge;
let codingTracker: CodingTracker;
let wakaTime: WakaTimeService;
let aiTracker: AiTokenTracker;
let agentMonitor: AgentMonitorService;
let agentApprovals: AgentApprovalService;
let agentRunner: AgentRunnerService;
let relay: RelayService;
let fileTransfer: FileTransferService;
let fileExplorer: FileExplorerService;
let screenshotSync: ScreenshotSyncService;
let clipboardHistory: ClipboardHistoryService;
let notificationCenter: NotificationCenterService;
let widgetData: WidgetDataService;
let genreLookup: GenreLookupService;
let lyricsService: LyricsService;
let antigravityMemory: AntigravityMemoryService;
let meetingNotes: MeetingNotesService;
let monevBridge: MonevBridgeService;
let pomodoro: PomodoroService;
let shutdownTimer: ShutdownTimerService;
let auth: AuthService;
let apiServer: RemoteApiServer;

let latestTelemetry: TelemetryData = {
  cpuPercent: 0,
  ramPercent: 0,
  ramUsedGb: 0,
  ramTotalGb: 0,
  diskPercent: 0,
  diskUsedGb: 0,
  diskTotalGb: 0,
  hasBattery: false,
  batteryPercent: 100,
  isCharging: true,
  netDownKbps: 0,
  netUpKbps: 0,
  hostname: os.hostname(),
  uptimeSec: 0,
  timestamp: Date.now(),
};

let latestProcesses: ProcessInfo[] = [];

let latestAudio: AudioState = {
  available: false,
  masterVolume: 50,
  masterMuted: false,
  deviceName: 'Audio',
  apps: [],
};

let latestAudioDevices: AudioDevicesState = { outputs: [], inputs: [] };
let latestWaveOutDevices: WaveOutDevice[] = [{ index: -1, name: 'System Default Output', channels: 2 }];

let latestMic: MicState = {
  available: false,
  muted: false,
  volume: 100,
  deviceName: 'Microphone',
  inUse: false,
  activeApps: [],
  callStartedAt: null,
};

let latestVoice: VoiceIntercomState = {
  active: false,
  speakerName: 'Phone Mic',
  level: 0,
  gain: 1.0,
  deviceIndex: -1,
  startedAt: null,
  lastTranscript: '',
};

let latestSystemQuick: SystemQuickState = {
  powerMode: 'balanced',
  nightLight: false,
  obsRunning: false,
  isFullscreen: false,
  fullscreenApp: null,
  focusAssist: false,
  timestamp: Date.now(),
};

let latestColorPick: ColorPickResult | null = null;

let latestBrightness: BrightnessState = {
  supported: false,
  method: 'none',
  brightness: 100,
};

let latestMedia: MediaNowPlaying = {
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
};

/* ── Auto-discovered + user-configured project workspaces (cached 60s for zero lag) ── */
let discoveredWorkspacesCache: { at: number; dirs: string[] } = { at: 0, dirs: [] };

function getEffectiveAgentWorkspaces(): string[] {
  const now = Date.now();
  if (now - discoveredWorkspacesCache.at > 60_000) {
    const found: string[] = [];
    const seen = new Set<string>();
    const addDir = (dir: string) => {
      try {
        const resolved = path.resolve(dir);
        const key = resolved.toLowerCase();
        if (seen.has(key)) return;
        if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) return;
        seen.add(key);
        found.push(resolved);
      } catch {
        // skip inaccessible dir
      }
    };

    // Always include current Bubob workspace first if present
    const bubobRoot = path.resolve(__dirname, '../../..');
    addDir(bubobRoot);

    // Scan common coding parent roots (e.g. d:\coding, ~/coding, ~/projects)
    const parentOfBubob = path.dirname(bubobRoot);
    const scanRoots = [
      parentOfBubob,
      path.join(os.homedir(), 'coding'),
      path.join(os.homedir(), 'projects'),
      path.join(os.homedir(), 'Projects'),
    ];
    for (const root of scanRoots) {
      try {
        if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) continue;
        // Avoid scanning drive roots like C:\ or user home directly
        if (path.dirname(root) === root || root.toLowerCase() === os.homedir().toLowerCase()) continue;
        const entries = fs.readdirSync(root, { withFileTypes: true });
        for (const e of entries) {
          if (!e.isDirectory() || e.name.startsWith('.') || e.name === 'node_modules') continue;
          addDir(path.join(root, e.name));
          if (found.length >= 50) break;
        }
      } catch {
        // ignore
      }
      if (found.length >= 50) break;
    }
    discoveredWorkspacesCache = { at: now, dirs: found };
  }

  const out: string[] = [];
  const seen = new Set<string>();
  for (const dir of [...settings.agentWorkspaces, ...discoveredWorkspacesCache.dirs]) {
    const key = path.resolve(dir).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(dir);
  }
  return out;
}

function buildSnapshot(): HubSnapshot {
  return {
    pcName: os.hostname(),
    connectedPhones: apiServer?.getConnectedCount() ?? 0,
    telemetry: latestTelemetry,
    topProcesses: latestProcesses,
    coding: codingTracker.getStats(),
    ai: aiTracker.getStats(),
    agents: agentMonitor.getSessions(),
    pendingApprovals: agentApprovals.listPending(),
    pomodoro: pomodoro.getState(),
    audio: latestAudio,
    audioDevices: latestAudioDevices,
    waveOutDevices: latestWaveOutDevices,
    mic: latestMic,
    voiceIntercom: latestVoice,
    systemQuick: latestSystemQuick,
    brightness: latestBrightness,
    media: latestMedia,
    lyrics: lyricsService.getState(),
    files: fileTransfer.listFiles(),
    screenshots: screenshotSync.list(),
    standbyActive: Boolean(standbyWindow && !standbyWindow.isDestroyed()),
    dropDir: fileTransfer.getDropDir(),
    clipboard: clipboardHistory.getState(),
    reminders: notificationCenter.getReminders(),
    notifications: notificationCenter.getNotifications(),
    calendarEvents: notificationCenter.getCalendarEvents(),
    customTiles: notificationCenter.getCustomTiles(),
    meetings: meetingNotes.list(),
    memoryStats: antigravityMemory.getStats(),
    widgets: widgetData.getState(),
    webDrawerBookmarks: settings.webDrawerBookmarks,
    lastColorPick: latestColorPick,
    monev: monevBridge.getState(),
    shutdownTimer: shutdownTimer.getState(),
    shortcuts: settings.shortcuts,
    allowArbitraryTerminal: settings.allowArbitraryTerminal,
    autoRetract: settings.autoRetract,
    hiddenUntilHover: settings.hiddenUntilHover,
    dwellHoverMs: settings.dwellHoverMs,
    islandShape: settings.islandShape,
    glassPreset: settings.glassPreset,
    albumTint: settings.albumTint,
    mediaProgressStyle: settings.mediaProgressStyle,
    visualizerStyle: settings.visualizerStyle,
    showLyrics: settings.showLyrics,
    gameStripEnabled: settings.gameStripEnabled,
    useMascot: settings.useMascot,
    completionSound: settings.completionSound,
    notchModules: settings.notchModules,
    recording: latestRecording,
    appearance: settings.appearance,
    agentFeed: agentMonitor.getFeed(),
    agentRuns: agentRunner?.list() ?? [],
    agentWorkspaces: getEffectiveAgentWorkspaces(),
    defaultAgentCli: settings.defaultAgentCli,
    relayStatus: relay?.getStatus() ?? { configured: false, state: 'off', phoneActive: false, lastPhoneAt: null, error: null },
    keepAwakeUntil: settings.keepAwakeUntil,
    timers: timers?.list() ?? [],
    downloads: downloads?.list() ?? [],
    privacyBlur: privacyWindows.length > 0,
    prayer: currentPrayerState(),
    brand: settings.brand,
  };
}

/* ── Prayer times (offline astronomy; follows the weather city unless coordinates are set) ── */
let prayerCache: { key: string; state: PrayerTimesState } | null = null;
function currentPrayerState(): PrayerTimesState | null {
  const p = settings.prayer;
  if (!p?.enabled) return null;
  const loc =
    p.latitude != null && p.longitude != null
      ? { latitude: p.latitude, longitude: p.longitude, name: p.label || 'Lokasi' }
      : widgetData?.lastLocation;
  if (!loc) return null;
  const now = new Date();
  // Recompute when the day, place or method changes, or once the "next" prayer has passed.
  const key = `${now.toDateString()}|${loc.latitude}|${loc.longitude}|${p.method}`;
  if (prayerCache && prayerCache.key === key && (prayerCache.state.next?.at ?? 0) > now.getTime()) return prayerCache.state;
  const state = prayerState(now, loc.latitude, loc.longitude, p.label || loc.name, p.method);
  prayerCache = { key, state };
  return state;
}

/* ── Keep Awake (Zenith idea): Electron's power-save blocker, with an optional end time ── */
let keepAwakeBlocker: number | null = null;
let keepAwakeTimer: NodeJS.Timeout | null = null;
function applyKeepAwake(minutes: number | null): void {
  if (keepAwakeTimer) clearTimeout(keepAwakeTimer);
  keepAwakeTimer = null;
  if (keepAwakeBlocker !== null && powerSaveBlocker.isStarted(keepAwakeBlocker)) powerSaveBlocker.stop(keepAwakeBlocker);
  keepAwakeBlocker = null;
  if (minutes === null) {
    settings.keepAwakeUntil = null;
  } else {
    keepAwakeBlocker = powerSaveBlocker.start('prevent-display-sleep');
    settings.keepAwakeUntil = minutes > 0 ? Date.now() + minutes * 60_000 : 0;
    if (minutes > 0) keepAwakeTimer = setTimeout(() => applyKeepAwake(null), minutes * 60_000);
  }
  storage.saveSettings(settings);
  pushSnapshotToUi();
  apiServer?.broadcast('keep_awake', { until: settings.keepAwakeUntil });
}

/** Normalizes the pasted URL and refuses keys that must never leave the Supabase dashboard. */
function sanitizeRelay(r: AppSettings['relay']): AppSettings['relay'] {
  const url = normalizeRelayUrl(r.url ?? '') ?? '';
  const anonKey = (r.anonKey ?? '').replace(/\s+/g, '').replace(/["']/g, '');
  const unsafe = anonKeyProblem(anonKey) === 'secret';
  return { enabled: Boolean(r.enabled && url && anonKey && !unsafe), url, anonKey: unsafe ? '' : anonKey };
}

/* ══════════════ Windows toolkit (Zenith ideas, built for Windows, light on resources) ══════════════
 * Everything here is on demand: windows are created lazily and only hidden, the app index is cached,
 * ports are scanned only when asked, downloads are event-driven, and timers use one setTimeout. */
let commandWindow: BrowserWindow | null = null;
let privacyWindows: BrowserWindow[] = [];
let timers: TimerService;
let downloads: DownloadWatcher;
let ports: PortService;
let winget: WingetService;
let commands: CommandService;
let pastingPlain = false;

function createCommandWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 680,
    height: 470,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    backgroundColor: '#00000000',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
  });
  win.setAlwaysOnTop(true, 'pop-up-menu');
  win.on('blur', () => win.hide());
  win.on('closed', () => {
    commandWindow = null;
  });
  loadRendererUrl(win, 'command');
  return win;
}

/** Alt+Space: one box for apps, actions, maths, timers, ports, translate and AI. */
function toggleCommandBar(): void {
  if (commandWindow && !commandWindow.isDestroyed() && commandWindow.isVisible()) {
    commandWindow.hide();
    return;
  }
  if (!commandWindow || commandWindow.isDestroyed()) commandWindow = createCommandWindow();
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const { x, y, width, height } = display.workArea;
  commandWindow.setPosition(Math.round(x + (width - 680) / 2), Math.round(y + height * 0.16));
  commandWindow.show();
  commandWindow.focus();
  commandWindow.webContents.send('bubob:command:open');
  commands.warm();
}

/** Writes text to the clipboard and pastes it into the app that was focused before. */
async function pasteText(text: string): Promise<void> {
  clipboard.writeText(text);
  if (commandWindow?.isVisible()) commandWindow.hide();
  await new Promise((r) => setTimeout(r, 140));
  await winHelper.sendKeyCombo('ctrl+v');
}

/** Ctrl+Alt+V: paste the clipboard as plain text (formatting stripped). */
async function pastePlain(): Promise<string> {
  if (pastingPlain) return '';
  const text = clipboard.readText();
  if (!text) return 'Nothing to paste';
  pastingPlain = true;
  try {
    clipboard.writeText(text);
    // Give the user time to release Ctrl+Alt so the synthetic Ctrl+V isn't read as Ctrl+Alt+V again.
    await new Promise((r) => setTimeout(r, 260));
    await winHelper.sendKeyCombo('ctrl+v');
    return 'Pasted as plain text';
  } finally {
    setTimeout(() => (pastingPlain = false), 400);
  }
}

/** Privacy curtain on every screen (Zenith's Privacy Blur): hides what's on screen until you come back. */
function setPrivacyBlur(on?: boolean): boolean {
  const active = privacyWindows.some((w) => !w.isDestroyed());
  const next = on === undefined ? !active : on;
  if (!next) {
    for (const w of privacyWindows) if (!w.isDestroyed()) w.close();
    privacyWindows = [];
  } else if (!active) {
    privacyWindows = screen.getAllDisplays().map((d) => {
      const w = new BrowserWindow({
        ...d.bounds,
        frame: false,
        skipTaskbar: true,
        alwaysOnTop: true,
        resizable: false,
        movable: false,
        fullscreenable: false,
        backgroundColor: '#050506',
        webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
      });
      w.setAlwaysOnTop(true, 'screen-saver');
      w.setBounds(d.bounds);
      w.on('closed', () => {
        privacyWindows = privacyWindows.filter((x) => x !== w);
        if (privacyWindows.length === 0) {
          pushSnapshotToUi();
          apiServer?.broadcast('privacy_blur', false);
        }
      });
      loadRendererUrl(w, 'privacy');
      return w;
    });
  }
  pushSnapshotToUi();
  apiServer?.broadcast('privacy_blur', next);
  return next;
}

function launchDetached(exe: string, args: string[] = []): void {
  const child = spawnChild(exe, args, { detached: true, stdio: 'ignore', windowsHide: false });
  child.on('error', () => undefined);
  child.unref();
}

function commandActions(): CommandAction[] {
  const downloadsDir = path.join(os.homedir(), 'Downloads');
  const a = (id: string, title: string, keywords: string, icon: string, run: CommandAction['run'], extra: Partial<CommandAction> = {}): CommandAction => ({
    id, title, keywords, icon, run, group: 'Actions', ...extra,
  });
  const b = (id: string, title: string, keywords: string, icon: string, run: CommandAction['run']): CommandAction => ({
    id, title, keywords, icon, run, group: 'Bubob',
  });
  return [
    a('paste-plain', 'Paste as plain text', 'clipboard formatting ctrl alt v', 'clipboard', () => pastePlain()),
    a('snip', 'Snip part of the screen', 'screenshot capture win shift s', 'camera', async () => {
      await winHelper.sendKeyCombo('win+shift+s');
    }),
    a('show-desktop', 'Show desktop', 'minimize all win d', 'monitor', async () => {
      await winHelper.sendKeyCombo('win+d');
    }),
    a('dark-mode', 'Toggle dark mode', 'theme light dark windows', 'moon', async () => `Windows is now in ${await toggleDarkMode()} mode`),
    a('night-light', 'Night light settings', 'blue light warm screen', 'sun', async () => {
      await winHelper.openSettingsUri('ms-settings:nightlight');
    }),
    a('downloads', 'Open Downloads', 'folder files', 'folder', async () => {
      await shell.openPath(downloadsDir);
    }),
    a('task-manager', 'Task Manager', 'processes cpu memory kill', 'activity', () => launchDetached('taskmgr.exe')),
    a('bluetooth', 'Bluetooth settings', 'earbuds headphones pair', 'bluetooth', async () => {
      await winHelper.openSettingsUri('ms-settings:bluetooth');
    }),
    a('lock', 'Lock this PC', 'lock screen win l away', 'lock', async () => {
      await winHelper.executePower('lock');
    }),
    a('sleep', 'Sleep', 'suspend standby power', 'power', async () => {
      await winHelper.executePower('sleep');
    }, { confirm: true }),
    a('empty-bin', 'Empty Recycle Bin', 'trash delete clean', 'trash', async () => {
      await emptyRecycleBin();
      return 'Recycle Bin emptied';
    }, { confirm: true }),
    b('privacy', privacyWindows.length ? 'Lift the privacy curtain' : 'Privacy curtain', 'hide screen blur away ctrl alt p', 'eye-off', () => {
      setPrivacyBlur();
    }),
    b('keep-awake', settings.keepAwakeUntil !== null ? 'Let the PC sleep again' : 'Keep the PC awake', 'caffeine no sleep coffee', 'coffee', () => {
      applyKeepAwake(settings.keepAwakeUntil !== null ? null : 0);
    }),
    b('standby', 'Standby display', 'clock ambient lock screen ctrl alt l', 'clock', () => {
      setStandbyWindowActive();
    }),
    b('mic', latestMic.muted ? 'Unmute microphone' : 'Mute microphone', 'mic microphone ctrl alt m', 'mic', async () => {
      await toggleGlobalMicMute();
    }),
    b('focus', pomodoro.getState().running ? 'Pause focus timer' : 'Start focus timer', 'pomodoro focus', 'timer', () => {
      pomodoro.toggle();
    }),
    b('monev', 'Fill Monev with AI', 'laporan monev report', 'clipboard-check', async () => {
      await monevBridge.sendCommand('generate_ai_and_fill', {});
      return 'Monev report drafted';
    }),
    b('monev-done', 'Tandai Monev sudah absen', 'monev absen selesai hadir done', 'clipboard-check', async () => {
      await monevBridge.sendCommand('mark_submitted_today', {});
      return 'Monev ditandai sudah absen hari ini';
    }),
    b('control', 'Open Control Center', 'settings bubob', 'settings', () => openControlCenter()),
    b('agents', 'AI agents', 'claude codex gemini antigravity', 'bot', () => openControlCenter('agents')),
    b('ports', 'Ports and processes', 'dev server localhost kill', 'plug', () => openControlCenter('system')),
    b('app-updates', 'Update apps', 'winget upgrade update software', 'download', () => openControlCenter('system')),
    b('phone', 'Pair a phone', 'qr android connect', 'smartphone', () => openControlCenter('phone')),
  ];
}

async function pairingInfoWithRelay() {
  return auth.createPairingInfo(apiServer.getPort() || settings.serverPort, os.hostname(), relay?.qrFields() ?? null);
}

/* ── Absolute cursor control for the phone's live remote screen ── */
let setPosUnsupported = false;
async function setCursorAbs(nx: number, ny: number): Promise<void> {
  const d = screen.getPrimaryDisplay();
  const tx = d.bounds.x + nx * (d.bounds.width - 1);
  const ty = d.bounds.y + ny * (d.bounds.height - 1);
  if (!setPosUnsupported) {
    try {
      const phys = screen.dipToScreenPoint({ x: Math.round(tx), y: Math.round(ty) });
      const res = await winHelper.setCursorPos(phys.x, phys.y);
      if (res?.ok) return;
      setPosUnsupported = true;
    } catch {
      // win-helper built before input.mouse.setpos existed — use relative moves instead
      setPosUnsupported = true;
    }
  }
  for (let i = 0; i < 4; i++) {
    const cur = screen.getCursorScreenPoint();
    const dx = (tx - cur.x) * d.scaleFactor;
    const dy = (ty - cur.y) * d.scaleFactor;
    if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
    await winHelper.moveMouse(dx, dy);
  }
}

function getCursorNormalized(): { x: number; y: number } | null {
  const d = screen.getPrimaryDisplay();
  const c = screen.getCursorScreenPoint();
  const x = (c.x - d.bounds.x) / d.bounds.width;
  const y = (c.y - d.bounds.y) / d.bounds.height;
  if (x < 0 || x > 1 || y < 0 || y > 1) return null;
  return { x, y };
}

/* ── Phone → PC mirroring via scrcpy (ADB). Bubob only launches it; scrcpy does the heavy lifting. ── */
function mirrorPhone(mode: 'wifi' | 'usb'): Promise<{ ok: boolean; message: string }> {
  const exe = settings.scrcpyPath.trim() || 'scrcpy';
  const ip = apiServer.getClientAddresses().find((a) => /^\d{1,3}(\.\d{1,3}){3}$/.test(a));
  const args = ['--window-title', `${settings.brand.appName} · Phone`, '--stay-awake'];
  if (mode === 'wifi') {
    if (!ip) {
      return Promise.resolve({ ok: false, message: 'Open Bubob on your phone first so the PC can see its Wi-Fi address.' });
    }
    args.push(`--tcpip=${ip}`);
  }
  return new Promise((resolve) => {
    let stderr = '';
    let settled = false;
    const done = (r: { ok: boolean; message: string }) => {
      if (!settled) {
        settled = true;
        resolve(r);
      }
    };
    try {
      const child = spawnChild(exe, args, {
        shell: !fs.existsSync(exe),
        windowsHide: true,
      });
      child.stderr?.on('data', (b: Buffer) => {
        stderr += b.toString('utf8');
      });
      child.on('error', () => done({ ok: false, message: 'scrcpy was not found. Install it, or set its path in Control Center → Phone.' }));
      child.on('exit', (code) => {
        if (code && code !== 0) {
          const tail = stderr.trim().split(/\r?\n/).slice(-2).join(' ');
          const notFound = /not recognized|not found/i.test(stderr);
          done({
            ok: false,
            message: notFound
              ? 'scrcpy was not found. Install it, or set its path in Control Center → Phone.'
              : tail || `scrcpy exited (${code}). Check that USB or Wireless debugging is on.`,
          });
        }
      });
      // Still running after a few seconds = the mirror window is up.
      setTimeout(() => done({ ok: true, message: mode === 'wifi' ? `Mirroring ${ip} over Wi-Fi` : 'Mirroring over USB' }), 3500);
    } catch (err) {
      done({ ok: false, message: err instanceof Error ? err.message : String(err) });
    }
  });
}

async function syncWakaTimeNow() {
  if (!wakaTime || !codingTracker) return null;
  try {
    const res = await wakaTime.sync(settings);
    const merged = codingTracker.mergeWakaTimeSync(res);
    pushSnapshotToUi();
    if (apiServer?.getConnectedCount() > 0) {
      apiServer.broadcast('coding', merged);
    }
    return merged;
  } catch {
    return codingTracker.getStats();
  }
}

function pushAgentRuns(runs: ReturnType<AgentRunnerService['list']>): void {
  for (const win of [mainWindow, controlWindow]) {
    if (win && !win.isDestroyed()) win.webContents.send('bubob:agents:runs', runs);
  }
  apiServer?.broadcast('agent_runs', runs);
}

let snapshotPushTimer: NodeJS.Timeout | null = null;
let lastSnapshotPushAt = 0;

function flushSnapshotToUi(): void {
  if (snapshotPushTimer) {
    clearTimeout(snapshotPushTimer);
    snapshotPushTimer = null;
  }
  lastSnapshotPushAt = Date.now();
  const activeWins = [mainWindow, overlayWindow, standbyWindow, controlWindow].filter(
    (w): w is BrowserWindow => Boolean(w && !w.isDestroyed() && w.isVisible()),
  );
  if (activeWins.length === 0) return;
  const snap = buildSnapshot();
  for (const win of activeWins) {
    win.webContents.send('bubob:snapshot', snap);
  }
}

/** Coalesces rapid snapshot pushes to max ~6 Hz so bursts never stall Electron IPC or cause UI flicker. */
function pushSnapshotToUi(): void {
  const elapsed = Date.now() - lastSnapshotPushAt;
  if (elapsed >= 160 && !snapshotPushTimer) {
    flushSnapshotToUi();
    return;
  }
  if (snapshotPushTimer) return;
  snapshotPushTimer = setTimeout(flushSnapshotToUi, Math.max(40, 160 - elapsed));
}

/** Droppy-style heads-up: briefly morphs the notch to show a volume/brightness/battery/mic change. */
function sendHud(event: HudEvent | null): void {
  if (!event || !isHudAllowed(event, settings.notchModules)) return;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('bubob:hud', event);
  }
}

/**
 * Tray Control Center — every advanced surface (settings, pairing, tools, widgets,
 * briefs, AI stats) lives here so the top notch can stay small and cute.
 */
function openControlCenter(section?: ControlSection): void {
  if (controlWindow && !controlWindow.isDestroyed()) {
    if (controlWindow.isMinimized()) controlWindow.restore();
    controlWindow.show();
    controlWindow.focus();
    if (section) controlWindow.webContents.send('bubob:control:navigate', section);
    return;
  }

  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const { x, y, width, height } = display.workArea;
  const winW = Math.min(1040, width - 48);
  const winH = Math.min(700, height - 48);
  const win = new BrowserWindow({
    x: Math.round(x + (width - winW) / 2),
    y: Math.round(y + (height - winH) / 2),
    width: winW,
    height: winH,
    minWidth: 760,
    minHeight: 520,
    show: false,
    title: `${settings.brand.appName} Control Center`,
    backgroundColor: '#0b0b0d',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#0b0b0d', symbolColor: '#a1a1aa', height: 44 },
    autoHideMenuBar: true,
    icon: createBubobTrayImage(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  controlWindow = win;
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => {
    controlWindow = null;
  });
  // Initial section rides in the hash so it never races the renderer's IPC listener.
  loadRendererUrl(win, section ? `control/${section}` : 'control');
}

function toggleControlCenter(): void {
  if (controlWindow && !controlWindow.isDestroyed() && controlWindow.isVisible() && controlWindow.isFocused()) {
    controlWindow.hide();
    return;
  }
  openControlCenter();
}

function setStandbyWindowActive(active?: boolean): boolean {
  const currentlyOpen = Boolean(standbyWindow && !standbyWindow.isDestroyed());
  const next = active === undefined ? !currentlyOpen : active;

  if (!next) {
    if (standbyWindow && !standbyWindow.isDestroyed()) {
      standbyWindow.close();
    }
    standbyWindow = null;
    pushSnapshotToUi();
    apiServer?.broadcast('standby', { active: false });
    return false;
  }

  if (standbyWindow && !standbyWindow.isDestroyed()) {
    standbyWindow.show();
    standbyWindow.focus();
    return true;
  }

  const display = screen.getPrimaryDisplay();
  const { x, y, width, height } = display.bounds;
  const win = new BrowserWindow({
    x,
    y,
    width,
    height,
    frame: false,
    fullscreen: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    backgroundColor: '#070709',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.on('closed', () => {
    standbyWindow = null;
    pushSnapshotToUi();
    apiServer?.broadcast('standby', { active: false });
  });
  loadRendererUrl(win, 'standby');
  standbyWindow = win;
  pushSnapshotToUi();
  apiServer?.broadcast('standby', { active: true });
  return true;
}

function makeThumbnailDataUrl(img: Electron.NativeImage): string {
  const size = img.getSize();
  const resized = size.width > 360 ? img.resize({ width: 360 }) : img;
  return `data:image/jpeg;base64,${resized.toJPEG(72).toString('base64')}`;
}

function getTopCenterBounds() {
  const display = screen.getPrimaryDisplay();
  const { x, y, width } = display.bounds;
  return {
    x: Math.round(x + (width - ISLAND_CANVAS_WIDTH) / 2),
    y,
    width: ISLAND_CANVAS_WIDTH,
    height: ISLAND_CANVAS_HEIGHT,
  };
}

function loadRendererUrl(win: BrowserWindow, hash = ''): void {
  const isDevFlag = process.argv.includes('--dev');
  const devUrl = process.env.VITE_DEV_SERVER_URL || (isDevFlag ? 'http://localhost:5173' : null);
  if (devUrl) {
    void win.loadURL(hash ? `${devUrl}#${hash}` : devUrl);
  } else {
    void win.loadFile(path.resolve(__dirname, '../../dist/index.html'), hash ? { hash } : undefined);
  }
}

function createDynamicIslandWindow(): BrowserWindow {
  const bounds = getTopCenterBounds();
  const win = new BrowserWindow({
    ...bounds,
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: settings.alwaysOnTop,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (settings.alwaysOnTop) {
    win.setAlwaysOnTop(true, 'screen-saver');
  }
  // Pure WS_EX_TRANSPARENT click-through (no `{ forward: true }` WH_MOUSE_LL hook).
  // The lightweight main-process cursor watcher toggles interactivity ONLY when entering the tight notch rect.
  mainWindowMouseIgnored = true;
  lastNotchHovered = false;
  win.setIgnoreMouseEvents(true);
  win.on('blur', () => {
    if (!lastNotchHovered) setMainWindowIgnoreMouse(true);
  });
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
    mainWindowMouseIgnored = true;
    lastNotchHovered = false;
  });
  loadRendererUrl(win);
  return win;
}

/** Returns the live notch window, recreating it cleanly if it was closed (e.g. via Alt+F4). */
function ensureMainWindow(): BrowserWindow {
  if (!mainWindow || mainWindow.isDestroyed()) {
    mainWindow = createDynamicIslandWindow();
  }
  return mainWindow;
}

function syncWidgetOverlayWindow(): void {
  const enabled = widgetData.getState().overlayEnabled;
  if (!enabled) {
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.close();
    }
    overlayWindow = null;
    return;
  }

  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.showInactive();
    return;
  }

  const display = screen.getPrimaryDisplay();
  const { x, y, width } = display.workArea;
  const win = new BrowserWindow({
    x: x + width - 310,
    y: y + 64,
    width: 290,
    height: 360,
    frame: false,
    transparent: true,
    resizable: true,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  overlayWindow = win;
  win.on('closed', () => {
    overlayWindow = null;
  });
  loadRendererUrl(win, 'overlay');
}

function openWebDrawerPopup(url: string, title = 'Bubob Web Drawer'): void {
  const cleanUrl = /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
  if (webDrawerWindow && !webDrawerWindow.isDestroyed()) {
    webDrawerWindow.setTitle(title);
    void webDrawerWindow.loadURL(cleanUrl);
    webDrawerWindow.show();
    webDrawerWindow.focus();
    return;
  }

  const display = screen.getPrimaryDisplay();
  const { x, y, width } = display.workArea;
  const win = new BrowserWindow({
    x: x + width - 460,
    y: y + 54,
    width: 440,
    height: 680,
    title,
    autoHideMenuBar: true,
    alwaysOnTop: true,
    backgroundColor: '#0d0f14',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  webDrawerWindow = win;
  win.on('closed', () => {
    webDrawerWindow = null;
  });
  void win.loadURL(cleanUrl);
}

function encodeRgbaPng(width: number, height: number, rgba: Uint8Array): Buffer {
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf: Buffer): number => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer): Buffer => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body), 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8-bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0; // filter None
    raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Signed distance to a rounded rectangle centred at (cx, cy) with half-size (hw, hh). */
function sdRoundRect(px: number, py: number, cx: number, cy: number, hw: number, hh: number, r: number): number {
  const qx = Math.abs(px - cx) - hw + r;
  const qy = Math.abs(py - cy) - hh + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

type Rgba = [number, number, number, number];

/** 4x4 supersampled rasteriser so tiny tray glyphs stay crisp at 100–200% scaling. */
function rasterize(w: number, h: number, shade: (x: number, y: number) => Rgba | null): Uint8Array {
  const rgba = new Uint8Array(w * h * 4);
  const ss = 4;
  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const c = shade(px + (sx + 0.5) / ss, py + (sy + 0.5) / ss);
          if (!c) continue;
          const alpha = c[3] / 255;
          r += c[0] * alpha;
          g += c[1] * alpha;
          b += c[2] * alpha;
          a += alpha;
        }
      }
      const idx = (py * w + px) * 4;
      if (a > 0) {
        rgba[idx] = Math.round(r / a);
        rgba[idx + 1] = Math.round(g / a);
        rgba[idx + 2] = Math.round(b / a);
        rgba[idx + 3] = Math.round((a / (ss * ss)) * 255);
      }
    }
  }
  return rgba;
}

/** Bubob's face: a graphite notch-pill with two soft white eyes — same identity as the notch. */
function createBubobTrayImage(): Electron.NativeImage {
  const w = 32;
  const h = 32;
  const rgba = rasterize(w, h, (x, y) => {
    const body = sdRoundRect(x, y, 16, 16, 14.5, 11.5, 9);
    if (body > 0) return null;
    const eyeL = sdRoundRect(x, y, 11.2, 16, 2.3, 4.4, 2.3);
    const eyeR = sdRoundRect(x, y, 20.8, 16, 2.3, 4.4, 2.3);
    if (eyeL <= 0 || eyeR <= 0) return [245, 245, 244, 255];
    if (body > -1.1) return [82, 82, 91, 255]; // hairline rim (zinc-600)
    return [17, 17, 19, 255];
  });
  return nativeImage.createFromBuffer(encodeRgbaPng(w, h, rgba));
}

function createFileDragImage(): Electron.NativeImage {
  const w = 32;
  const h = 32;
  const rgba = rasterize(w, h, (x, y) => {
    const card = sdRoundRect(x, y, 16, 16, 11, 13.5, 4);
    if (card > 0) return null;
    // three text lines
    for (const [cy, hw] of [[11, 6.5], [16, 6.5], [21, 4.5]] as const) {
      if (sdRoundRect(x, y, 16 - (6.5 - hw), cy, hw, 1, 1) <= 0) return [244, 244, 245, 255];
    }
    if (card > -1.2) return [249, 115, 22, 255]; // warm tungsten rim = "in flight"
    return [24, 24, 27, 245];
  });
  return nativeImage.createFromBuffer(encodeRgbaPng(w, h, rgba));
}

function createTrayIcon(): Tray {
  const icon = createBubobTrayImage();
  const t = new Tray(icon);
  t.setToolTip(`${settings.brand.appName} — click for Control Center`);

  // Menu is rebuilt on every right-click so checkbox states (mic, DND) are always live.
  const buildMenu = (): Electron.Menu =>
    Menu.buildFromTemplate([
      { label: 'Open Control Center', click: () => openControlCenter('overview') },
      { label: 'Settings', click: () => openControlCenter('settings') },
      { label: 'Pair phone', click: () => openControlCenter('phone') },
      { type: 'separator' },
      {
        label: mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() ? 'Hide notch' : 'Show notch',
        click: () => {
          if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) {
            mainWindow.hide();
          } else {
            const win = ensureMainWindow();
            win.showInactive();
            pushSnapshotToUi();
          }
        },
      },
      { label: 'Standby display', accelerator: 'Ctrl+Alt+L', click: () => setStandbyWindowActive() },
      {
        label: 'Mute microphone',
        type: 'checkbox',
        checked: latestMic.muted,
        accelerator: 'Ctrl+Alt+M',
        click: () => void toggleGlobalMicMute(),
      },
      {
        label: 'Keep awake',
        type: 'checkbox',
        checked: settings.keepAwakeUntil !== null,
        click: () => applyKeepAwake(settings.keepAwakeUntil !== null ? null : 0),
      },
      {
        label: 'Do not disturb',
        type: 'checkbox',
        checked: latestSystemQuick.focusAssist,
        click: () => {
          latestSystemQuick = { ...latestSystemQuick, focusAssist: !latestSystemQuick.focusAssist };
          pushSnapshotToUi();
        },
      },
      { type: 'separator' },
      { label: `Quit ${settings.brand.appName}`, click: () => app.quit() },
    ]);

  t.on('click', () => toggleControlCenter());
  t.on('right-click', () => t.popUpContextMenu(buildMenu()));
  return t;
}

async function captureScreenJpegElectron(maxWidth = 1280, quality = 70): Promise<Buffer> {
  try {
    const primary = screen.getPrimaryDisplay();
    const scale = primary.scaleFactor || 1;
    const width = Math.min(maxWidth, Math.round(primary.size.width * scale));
    const height = Math.round((primary.size.height / primary.size.width) * width);

    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width, height },
    });
    if (sources.length > 0 && !sources[0].thumbnail.isEmpty()) {
      return sources[0].thumbnail.toJPEG(Math.max(20, Math.min(95, quality)));
    }
  } catch {
    // Fall back to win-helper GDI capture
  }
  const res = await winHelper.captureScreenshot(maxWidth, quality);
  return Buffer.from(res.dataBase64, 'base64');
}

async function refreshMediaNow(): Promise<void> {
  try {
    const rawMedia = await winHelper.getNowPlaying();
    latestMedia = genreLookup ? genreLookup.attachAndResolve(rawMedia) : rawMedia;
    lyricsService.updateForMedia(latestMedia);
    pushSnapshotToUi();
    apiServer?.broadcast('media', latestMedia);
    apiServer?.broadcast('lyrics', lyricsService.getState());
  } catch {
    // Ignore transient errors
  }
}

async function toggleGlobalMicMute(explicitMuted?: boolean): Promise<MicState> {
  try {
    const raw = await winHelper.setMicState(
      typeof explicitMuted === 'boolean' ? { muted: explicitMuted } : { toggle: true },
    );
    latestMic = {
      ...raw,
      callStartedAt: raw.inUse ? (latestMic.callStartedAt ?? Date.now()) : null,
    };
    notificationCenter.pushNotification({
      title: latestMic.muted ? 'Microphone Muted' : 'Microphone Live',
      body: latestMic.deviceName,
      source: 'mic',
    });
    sendHud({ kind: 'mic', value: latestMic.volume, muted: latestMic.muted, at: Date.now() });
    pushSnapshotToUi();
    apiServer?.broadcast('mic', latestMic);
  } catch {
    // ignore if no capture device
  }
  return latestMic;
}

function setupIpc(): void {
  ipcMain.handle('bubob:snapshot', () => buildSnapshot());
  ipcMain.handle('bubob:settings:get', () => settings);
  ipcMain.handle('bubob:settings:update', async (_evt, partial: Partial<AppSettings>) => {
    const prevAutoStart = settings.autoStart;
    const prevCity = settings.weatherCity;
    const prevIcs = settings.calendarIcsUrl;
    settings = {
      ...settings,
      ...partial,
      brand: {
        ...settings.brand,
        ...(partial.brand ?? {}),
      },
      notchModules: {
        ...settings.notchModules,
        ...(partial.notchModules ?? {}),
      },
      appearance: {
        ...settings.appearance,
        ...(partial.appearance ?? {}),
      },
      relay: sanitizeRelay({ ...settings.relay, ...(partial.relay ?? {}) }),
      prayer: { ...settings.prayer, ...(partial.prayer ?? {}) },
    };
    if (typeof partial.autoStart === 'boolean' && partial.autoStart !== prevAutoStart) {
      const status = autoStartService.setEnabled(partial.autoStart);
      settings.autoStart = status.enabled;
    }
    storage.saveSettings(settings);
    codingTracker.updateConfig(settings.trackedProcesses, settings.idleThresholdSec);
    aiTracker.updateSettings(settings);
    meetingNotes.updateSettings(settings);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setAlwaysOnTop(settings.alwaysOnTop, 'screen-saver');
    }
    if (settings.weatherCity !== prevCity) {
      void widgetData.refreshWeather(settings.weatherCity);
    }
    if (settings.calendarIcsUrl !== prevIcs) {
      void notificationCenter.syncIcsUrl(settings.calendarIcsUrl);
    }
    if (partial.relay) relay.restart();
    if (partial.prayer) prayerCache = null;
    pushSnapshotToUi();
    apiServer.broadcast('snapshot', buildSnapshot());
    return settings;
  });

  ipcMain.handle('bubob:pairing:get', () => pairingInfoWithRelay());

  // Internet relay (Supabase, end-to-end sealed) — replaces Tailscale
  ipcMain.handle('bubob:relay:sql', () => RELAY_SETUP_SQL);
  ipcMain.handle('bubob:relay:reset', () => {
    relay.resetSecrets();
    return true;
  });
  ipcMain.handle('bubob:relay:check', (_evt, url: string, anonKey: string) => ({
    url: normalizeRelayUrl(url ?? ''),
    keyProblem: anonKeyProblem(anonKey ?? ''),
  }));

  // Command bar
  ipcMain.handle('bubob:command:query', (_evt, text: string) => commands.query(String(text ?? '')));
  ipcMain.handle('bubob:command:run', async (_evt, id: string, text: string) => {
    try {
      const out = await commands.run(String(id), String(text ?? ''));
      if (!out.stay && out.ok && commandWindow?.isVisible()) commandWindow.hide();
      return out;
    } catch (err) {
      return { ok: false, stay: true, message: err instanceof Error ? err.message : String(err) };
    }
  });
  ipcMain.on('bubob:command:hide', () => commandWindow?.hide());

  // Timers, ports, privacy curtain
  ipcMain.handle('bubob:timers:start', (_evt, minutes: number, label?: string) => timers.start(minutes, label));
  ipcMain.handle('bubob:timers:pause', (_evt, id: string, paused: boolean) => timers.pause(id, paused));
  ipcMain.handle('bubob:timers:cancel', (_evt, id: string) => timers.cancel(id));
  ipcMain.handle('bubob:ports:list', () => ports.list());
  ipcMain.handle('bubob:winget:state', () => winget.getState());
  ipcMain.handle('bubob:winget:check', () => winget.check());
  ipcMain.handle('bubob:winget:upgrade', (_evt, target: string) => winget.upgrade(String(target ?? '')));
  ipcMain.handle('bubob:ports:kill', async (_evt, pid: number) => {
    await ports.kill(Number(pid));
    return ports.list();
  });
  ipcMain.handle('bubob:privacy:set', (_evt, on?: boolean) => setPrivacyBlur(on));

  // Keep Awake
  ipcMain.handle('bubob:keep-awake', (_evt, minutes: number | null) => {
    applyKeepAwake(minutes === null ? null : Math.max(0, Math.min(24 * 60, Number(minutes) || 0)));
    return settings.keepAwakeUntil;
  });
  ipcMain.handle('bubob:devices:list', () => auth.getPairedDevices());
  ipcMain.handle('bubob:devices:revoke', (_evt, id: string) => auth.revokeDevice(id));

  ipcMain.handle('bubob:ai:log', (_evt, entry) => {
    const saved = aiTracker.addManualEntry(entry);
    pushSnapshotToUi();
    apiServer.broadcast('ai', aiTracker.getStats());
    return saved;
  });
  ipcMain.handle('bubob:coding:sync-wakatime', async () => {
    return syncWakaTimeNow();
  });

  ipcMain.handle('bubob:ai:refresh', async () => {
    const stats = await aiTracker.refreshAsync();
    pushSnapshotToUi();
    apiServer.broadcast('ai', stats);
    return stats;
  });

  ipcMain.handle(
    'bubob:ai:calibrate-quota',
    (_evt, opts: { remainingPercent?: number | null; limitTokens?: number; windowHours?: number }) => {
      settings = {
        ...settings,
        ...(opts.limitTokens !== undefined ? { antigravityQuotaLimitTokens: Math.round(opts.limitTokens) } : {}),
        ...(opts.windowHours !== undefined ? { antigravityQuotaWindowHours: Math.round(opts.windowHours) } : {}),
        ...(opts.remainingPercent !== undefined
          ? {
              antigravityCalibratedRemainingPct: opts.remainingPercent,
              antigravityCalibratedAt: opts.remainingPercent === null ? null : Date.now(),
            }
          : {}),
      };
      storage.saveSettings(settings);
      aiTracker.updateSettings(settings);
      const stats = aiTracker.getStats();
      pushSnapshotToUi();
      apiServer.broadcast('ai', stats);
      return stats;
    },
  );

  // Office Brief / Meeting Notes
  ipcMain.handle(
    'bubob:meetings:create',
    async (_evt, input: { title?: string; transcript: string; durationSec?: number }) => {
      const note = await meetingNotes.createFromTranscript({
        ...input,
        source: 'desktop',
      });
      pushSnapshotToUi();
      apiServer.broadcast('meetings', meetingNotes.list());
      return note;
    },
  );
  ipcMain.handle('bubob:meetings:update', async (_evt, id: string, patch) => {
    const updated = await meetingNotes.updateMeeting(id, patch);
    if (updated && patch?.pushToTodos) {
      for (const act of updated.actionPlan) {
        if (!act.done) widgetData.addTodo(act.text);
      }
    }
    pushSnapshotToUi();
    apiServer.broadcast('meetings', meetingNotes.list());
    return updated;
  });
  ipcMain.handle('bubob:meetings:delete', (_evt, id: string) => {
    const ok = meetingNotes.deleteMeeting(id);
    pushSnapshotToUi();
    apiServer.broadcast('meetings', meetingNotes.list());
    return ok;
  });
  ipcMain.handle('bubob:meetings:open-notepad', async (_evt, id: string) => {
    const note = meetingNotes.getById(id);
    if (note?.markdownFilePath && fs.existsSync(note.markdownFilePath)) {
      await shell.openPath(note.markdownFilePath);
      return true;
    }
    await shell.openPath(meetingNotes.getNotesDir());
    return true;
  });

  ipcMain.handle('bubob:pomodoro', (_evt, action: string, phase?: PomodoroPhase) => {
    switch (action) {
      case 'start': return pomodoro.start();
      case 'pause': return pomodoro.pause();
      case 'toggle': return pomodoro.toggle();
      case 'reset': return pomodoro.reset();
      case 'skip': return pomodoro.skip();
      case 'mode': return pomodoro.setMode(phase ?? 'focus');
      default: return pomodoro.getState();
    }
  });

  ipcMain.handle('bubob:media:control', async (_evt, action: 'play_pause' | 'next' | 'prev' | 'stop') => {
    await winHelper.controlMediaSmart(action);
    setTimeout(() => void refreshMediaNow(), 220);
    return { ok: true };
  });

  ipcMain.handle('bubob:approval:resolve', (_evt, id: string, decision: 'allow' | 'deny') =>
    agentApprovals.resolveApproval(id, decision),
  );
  ipcMain.handle('bubob:approval:simulate', () => agentApprovals.simulateTestApproval());
  ipcMain.handle('bubob:claude-hook:status', () => agentApprovals.isClaudeHookInstalled());
  ipcMain.handle('bubob:claude-hook:set', (_evt, install: boolean) =>
    install
      ? agentApprovals.installClaudeCodeHook(apiServer.getPort() || settings.serverPort)
      : agentApprovals.uninstallClaudeCodeHook(),
  );

  ipcMain.handle('bubob:screen-chat', async (_evt, question: string, includeScreen: boolean) => {
    let screenshotBase64: string | null = null;
    if (includeScreen) {
      const buf = await captureScreenJpegElectron(1280, 72);
      screenshotBase64 = buf.toString('base64');
    }
    const res = await askVisionModel({
      question,
      screenshotJpegBase64: screenshotBase64,
      settings,
    });
    if (res.inputTokens > 0 || res.outputTokens > 0) {
      aiTracker.addManualEntry({
        provider: res.provider,
        model: res.model,
        inputTokens: res.inputTokens,
        outputTokens: res.outputTokens,
        note: 'Ask Bubob',
      });
      pushSnapshotToUi();
      apiServer.broadcast('ai', aiTracker.getStats());
    }
    return { answer: res.answer, model: res.model, provider: res.provider };
  });

  ipcMain.handle('bubob:clipboard:ocr', async (_evt, imageDataUrl: string) => {
    const base64 = imageDataUrl.includes(',') ? imageDataUrl.split(',')[1] : imageDataUrl;
    const res = await askVisionModel({
      question: 'Extract and return all readable text from this image accurately. Return only the extracted text.',
      screenshotJpegBase64: base64,
      settings,
    });
    if (res.answer.trim()) {
      clipboard.writeText(res.answer.trim());
      clipboardHistory.recordText(res.answer.trim());
    }
    return { text: res.answer, model: res.model };
  });

  // Cursor offset from the notch face, so Bubob's eyes can glance at the pointer anywhere on screen.
  ipcMain.handle('bubob:cursor:offset', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return { dx: 0, dy: 0 };
    const cursor = screen.getCursorScreenPoint();
    const [wx, wy] = mainWindow.getPosition();
    const [ww] = mainWindow.getSize();
    return { dx: cursor.x - (wx + ww / 2), dy: cursor.y - (wy + 16) };
  });

  // AI console: headless agent runs + workspaces
  ipcMain.handle('bubob:agents:run', (_evt, input: { cli: AgentCli; prompt: string; cwd?: string }) => {
    const cwd = AgentRunnerService.resolveCwd(input.cwd, getEffectiveAgentWorkspaces());
    return agentRunner.run(input.cli, input.prompt, cwd);
  });
  ipcMain.handle('bubob:agents:stop', (_evt, id: string) => agentRunner.stop(id));
  ipcMain.handle('bubob:workspaces:add', async (evt) => {
    const parent = BrowserWindow.fromWebContents(evt.sender) ?? controlWindow ?? mainWindow;
    const opts: Electron.OpenDialogOptions = { title: 'Choose a project folder for AI agents', properties: ['openDirectory'] };
    const res = parent ? await dialog.showOpenDialog(parent, opts) : await dialog.showOpenDialog(opts);
    if (res.canceled || !res.filePaths[0]) return settings.agentWorkspaces;
    const next = [...new Set([...settings.agentWorkspaces, res.filePaths[0]])];
    settings = { ...settings, agentWorkspaces: next };
    storage.saveSettings(settings);
    pushSnapshotToUi();
    return next;
  });
  ipcMain.handle('bubob:workspaces:remove', (_evt, dir: string) => {
    settings = { ...settings, agentWorkspaces: settings.agentWorkspaces.filter((w) => w !== dir) };
    storage.saveSettings(settings);
    pushSnapshotToUi();
    return settings.agentWorkspaces;
  });

  // Monev Helper (Chrome extension) from the notch / Control Center
  ipcMain.handle('bubob:monev:command', async (_evt, action: string, payload?: Record<string, unknown>) => {
    const result = await monevBridge.sendCommand(action, payload ?? {});
    pushSnapshotToUi();
    return { result, state: monevBridge.getState() };
  });

  // Phone → PC mirror (scrcpy)
  ipcMain.handle('bubob:phone:mirror', (_evt, mode: 'wifi' | 'usb') => mirrorPhone(mode === 'usb' ? 'usb' : 'wifi'));
  ipcMain.handle('bubob:phone:addresses', () => apiServer.getClientAddresses());

  // Tray Control Center
  ipcMain.handle('bubob:control:open', (_evt, section?: ControlSection) => {
    openControlCenter(section);
  });

  // Screen recording runs in the notch renderer (MediaRecorder); other windows ask it via main.
  ipcMain.handle('bubob:recording:toggle', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('bubob:recording:command', latestRecording.active ? 'stop' : 'start');
    }
  });
  ipcMain.on('bubob:recording:state', (_evt, state: RecordingState) => {
    latestRecording = {
      active: Boolean(state?.active),
      startedAt: state?.active ? (state.startedAt ?? Date.now()) : null,
    };
    pushSnapshotToUi();
  });

  // File Shelf + Bubob Drop
  ipcMain.handle('bubob:files:pick', async (evt) => {
    const parent = BrowserWindow.fromWebContents(evt.sender) ?? mainWindow;
    if (!parent) return [];
    const res = await dialog.showOpenDialog(parent, {
      title: 'Add files to Bubob Shelf & Drop',
      properties: ['openFile', 'multiSelections'],
    });
    if (res.canceled || res.filePaths.length === 0) return [];
    const shared: TransferFileItem[] = [];
    for (const fp of res.filePaths) {
      const item = fileTransfer.sharePcFile(fp);
      if (item) shared.push(item);
    }
    return shared;
  });

  ipcMain.handle('bubob:files:sharePaths', (_evt, paths: string[]) => {
    const shared: TransferFileItem[] = [];
    for (const fp of paths) {
      if (typeof fp === 'string' && fp.trim()) {
        const item = fileTransfer.sharePcFile(fp);
        if (item) shared.push(item);
      }
    }
    return shared;
  });

  ipcMain.on('bubob:files:drag-out', (evt, filePaths: string | string[]) => {
    const list = (Array.isArray(filePaths) ? filePaths : [filePaths])
      .filter((p) => typeof p === 'string' && p.length > 0 && fs.existsSync(p));
    if (list.length === 0) return;
    const icon = createFileDragImage();
    evt.sender.startDrag({
      file: list[0],
      files: list,
      icon,
    });
  });

  ipcMain.handle('bubob:files:qr-share', async (_evt, fileId: string) => {
    const token = fileTransfer.createQuickShareToken(fileId);
    if (!token) return null;
    const hosts = getLanAddresses();
    const port = apiServer.getPort() || settings.serverPort;
    const url = `http://${hosts[0]}:${port}/dl/${token.token}`;
    const qrDataUrl = await QRCode.toDataURL(url, {
      width: 200,
      margin: 2,
      color: { dark: '#090b10', light: '#ffffff' },
    });
    return { url, qrDataUrl, expiresAt: token.expiresAt };
  });

  ipcMain.handle('bubob:files:open', async (_evt, filePath: string) => {
    await shell.openPath(filePath);
  });
  ipcMain.handle('bubob:files:reveal', (_evt, filePath: string) => {
    shell.showItemInFolder(filePath);
  });
  ipcMain.handle('bubob:files:openFolder', async () => {
    await shell.openPath(fileTransfer.getDropDir());
  });
  ipcMain.handle('bubob:files:remove', (_evt, id: string) => fileTransfer.removeItem(id));

  // Clipboard & Snippets
  ipcMain.handle('bubob:clipboard:copy', (_evt, id: string) => {
    const item = clipboardHistory.getState().items.find((i) => i.id === id);
    if (!item) return false;
    if (item.kind === 'image' && item.imageDataUrl) {
      clipboard.writeImage(nativeImage.createFromDataURL(item.imageDataUrl));
    } else {
      clipboard.writeText(item.text);
    }
    return true;
  });
  ipcMain.handle('bubob:clipboard:pin', (_evt, id: string) => clipboardHistory.togglePin(id));
  ipcMain.handle('bubob:clipboard:delete', (_evt, id: string) => clipboardHistory.deleteItem(id));
  ipcMain.handle('bubob:clipboard:clear', () => clipboardHistory.clearUnpinned());
  ipcMain.handle('bubob:snippet:add', (_evt, input) => clipboardHistory.addSnippet(input));
  ipcMain.handle('bubob:snippet:delete', (_evt, id: string) => clipboardHistory.deleteSnippet(id));
  ipcMain.handle('bubob:clipboard:write-text', (_evt, text: string) => {
    clipboard.writeText(text);
    return true;
  });

  // System Controls, Audio, Mic & Capture Tools
  ipcMain.handle('bubob:audio:master', async (_evt, volume?: number, muted?: boolean) => {
    const prevAudio = latestAudio;
    latestAudio = await winHelper.setMasterVolume(volume, muted);
    sendHud(diffAudioHud(prevAudio, latestAudio));
    pushSnapshotToUi();
    apiServer.broadcast('audio', latestAudio);
    return latestAudio;
  });
  ipcMain.handle('bubob:brightness:set', async (_evt, brightness: number) => {
    const prevBrightness = latestBrightness;
    latestBrightness = await winHelper.setBrightness(brightness);
    sendHud(diffBrightnessHud(prevBrightness, latestBrightness));
    pushSnapshotToUi();
    apiServer.broadcast('brightness', latestBrightness);
    return latestBrightness;
  });
  ipcMain.handle('bubob:audio:device-set', async (_evt, deviceId: string) => {
    const res = await winHelper.setDefaultAudioDevice(deviceId);
    latestAudioDevices = res.devices;
    latestAudio = res.audio;
    pushSnapshotToUi();
    apiServer.broadcast('audio', latestAudio);
    return res;
  });
  ipcMain.handle('bubob:mic:toggle', (_evt, muted?: boolean) => toggleGlobalMicMute(muted));
  ipcMain.handle('bubob:system:power-mode', async (_evt, mode: 'balanced' | 'high_performance' | 'power_saver') => {
    const res = await winHelper.setPowerMode(mode);
    latestSystemQuick = { ...latestSystemQuick, powerMode: mode };
    pushSnapshotToUi();
    return res;
  });
  ipcMain.handle('bubob:system:uri', (_evt, uri: string) => winHelper.openSettingsUri(uri));
  ipcMain.handle('bubob:system:focus-toggle', () => {
    latestSystemQuick = { ...latestSystemQuick, focusAssist: !latestSystemQuick.focusAssist };
    pushSnapshotToUi();
    return latestSystemQuick.focusAssist;
  });

  ipcMain.handle('bubob:capture:color', async () => {
    const picked = await winHelper.pickColorAtCursor();
    latestColorPick = picked;
    clipboard.writeText(picked.hex);
    clipboardHistory.recordText(picked.hex);
    pushSnapshotToUi();
    return picked;
  });

  ipcMain.handle('bubob:capture:screenshot', async () => {
    const capturesDir = path.join(os.homedir(), 'Pictures', 'Bubob Captures');
    fs.mkdirSync(capturesDir, { recursive: true });
    const buf = await captureScreenJpegElectron(2560, 90);
    const filename = `bubob-${new Date().toISOString().replace(/[:.]/g, '-')}.jpg`;
    const fullPath = path.join(capturesDir, filename);
    fs.writeFileSync(fullPath, buf);
    const img = nativeImage.createFromBuffer(buf);
    screenshotSync.recordFromBuffer({
      buffer: buf,
      source: 'pc',
      name: filename,
      ext: 'jpg',
      thumbnailDataUrl: makeThumbnailDataUrl(img),
    });
    // Mark PNG representation seen so clipboard watcher doesn't duplicate
    screenshotSync.markHashSeen(img.toPNG());
    clipboard.writeImage(img);
    fileTransfer.sharePcFile(fullPath);
    notificationCenter.pushNotification({
      title: 'Screenshot synced to phone',
      body: `Saved & copied (${filename})`,
      source: 'system',
    });
    return { filePath: fullPath, copied: true };
  });

  // 2-Way Screenshots & Standby Display IPC
  ipcMain.handle('bubob:screenshots:copy', (_evt, id: string) => {
    const item = screenshotSync.getById(id);
    if (!item || !fs.existsSync(item.filePath)) return false;
    const img = nativeImage.createFromPath(item.filePath);
    if (img.isEmpty()) return false;
    screenshotSync.markHashSeen(img.toPNG());
    clipboard.writeImage(img);
    return true;
  });
  ipcMain.handle('bubob:screenshots:delete', (_evt, id: string) => screenshotSync.deleteItem(id));
  ipcMain.handle('bubob:screenshots:open-folder', async () => {
    await shell.openPath(screenshotSync.getDirectory());
  });
  ipcMain.handle('bubob:standby:set', (_evt, active?: boolean) => setStandbyWindowActive(active));
  ipcMain.handle('bubob:standby:os-lock', async () => {
    setStandbyWindowActive(false);
    await winHelper.executePower('lock');
  });

  ipcMain.handle('bubob:capture:source-id', async () => {
    const sources = await desktopCapturer.getSources({ types: ['screen'] });
    return sources[0]?.id ?? null;
  });

  ipcMain.handle('bubob:capture:save-recording', (_evt, buf: Uint8Array | Buffer, ext = 'webm') => {
    const capturesDir = path.join(os.homedir(), 'Videos', 'Bubob Recordings');
    fs.mkdirSync(capturesDir, { recursive: true });
    const filename = `bubob-rec-${new Date().toISOString().replace(/[:.]/g, '-')}.${ext}`;
    const fullPath = path.join(capturesDir, filename);
    fs.writeFileSync(fullPath, Buffer.from(buf));
    const shared = fileTransfer.sharePcFile(fullPath);
    notificationCenter.pushNotification({
      title: 'Screen recording saved',
      body: filename,
      source: 'system',
    });
    return { filePath: fullPath, shared };
  });

  ipcMain.handle('bubob:voice:stop', async () => {
    await apiServer.forceStopVoiceIntercom();
  });

  // Reminders, Notifications & Calendar
  ipcMain.handle('bubob:reminders:add', (_evt, input) => {
    notificationCenter.addReminder(input);
    return notificationCenter.getReminders();
  });
  ipcMain.handle('bubob:reminders:complete', (_evt, id: string) => {
    notificationCenter.completeReminder(id);
    return notificationCenter.getReminders();
  });
  ipcMain.handle('bubob:reminders:snooze', (_evt, id: string, minutes?: number) => {
    notificationCenter.snoozeReminder(id, minutes);
    return notificationCenter.getReminders();
  });
  ipcMain.handle('bubob:reminders:delete', (_evt, id: string) => {
    notificationCenter.deleteReminder(id);
    return notificationCenter.getReminders();
  });
  ipcMain.handle('bubob:notifications:dismiss', (_evt, id: string) => {
    notificationCenter.dismissNotification(id);
    return notificationCenter.getNotifications();
  });
  ipcMain.handle('bubob:notifications:clear', () => notificationCenter.clearNotifications());
  ipcMain.handle('bubob:calendar:add', (_evt, input) => {
    notificationCenter.addCalendarEvent(input);
    return notificationCenter.getCalendarEvents();
  });
  ipcMain.handle('bubob:calendar:delete', (_evt, id: string) => {
    notificationCenter.deleteCalendarEvent(id);
    return notificationCenter.getCalendarEvents();
  });
  ipcMain.handle('bubob:calendar:sync-ics', (_evt, url: string) => notificationCenter.syncIcsUrl(url));

  // Widgets & Overlays
  ipcMain.handle('bubob:widgets:todo-add', (_evt, text: string) => {
    widgetData.addTodo(text);
    return widgetData.getState();
  });
  ipcMain.handle('bubob:widgets:todo-toggle', (_evt, id: string) => widgetData.toggleTodo(id));
  ipcMain.handle('bubob:widgets:todo-delete', (_evt, id: string) => widgetData.deleteTodo(id));
  ipcMain.handle('bubob:widgets:note-set', (_evt, note: string) => widgetData.setQuickNote(note));
  ipcMain.handle('bubob:widgets:weather-refresh', async (_evt, city?: string) => {
    if (city && city.trim()) {
      settings.weatherCity = city.trim();
      storage.saveSettings(settings);
    }
    await widgetData.refreshWeather(settings.weatherCity);
    return widgetData.getState();
  });
  ipcMain.handle('bubob:widgets:sites-ping', async () => {
    await widgetData.pingSites();
    return widgetData.getState();
  });
  ipcMain.handle('bubob:widgets:site-add', (_evt, name: string, url: string) => widgetData.addSiteMonitor(name, url));
  ipcMain.handle('bubob:widgets:site-remove', (_evt, id: string) => widgetData.removeSiteMonitor(id));
  ipcMain.handle('bubob:widgets:clock-add', (_evt, label: string, tz: string) => widgetData.addWorldClock(label, tz));
  ipcMain.handle('bubob:widgets:clock-remove', (_evt, id: string) => widgetData.removeWorldClock(id));
  ipcMain.handle('bubob:widgets:photo-pick', async (evt) => {
    const parent = BrowserWindow.fromWebContents(evt.sender) ?? mainWindow;
    if (!parent) return widgetData.getState();
    const res = await dialog.showOpenDialog(parent, {
      title: 'Choose photo for Bubob Photos widget',
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
      properties: ['openFile'],
    });
    if (!res.canceled && res.filePaths[0]) {
      const img = nativeImage.createFromPath(res.filePaths[0]).resize({ width: 320 });
      widgetData.addPhoto(img.toDataURL());
    }
    return widgetData.getState();
  });
  ipcMain.handle('bubob:widgets:photo-remove', (_evt, index: number) => widgetData.removePhoto(index));
  ipcMain.handle('bubob:widgets:overlay', (_evt, enabled: boolean, widgets?: string[]) => {
    const next = widgetData.setOverlayConfig(enabled, widgets);
    syncWidgetOverlayWindow();
    return next;
  });
  ipcMain.handle('bubob:web-drawer:open', (_evt, url: string, title?: string) => {
    openWebDrawerPopup(url, title);
  });

  // Power & Window
  ipcMain.handle('bubob:shutdown:cancel', () => shutdownTimer.cancel());
  ipcMain.handle('bubob:shutdown:schedule', (_evt, action: PowerAction, minutes: number) =>
    shutdownTimer.schedule(action, minutes),
  );

  ipcMain.on('bubob:window:ignore-mouse', (_evt, ignore: boolean) => {
    setMainWindowIgnoreMouse(Boolean(ignore));
  });

  ipcMain.on('bubob:window:hit-rect', (_evt, rect: Partial<NotchHitRect>) => {
    if (!rect || typeof rect !== 'object') return;
    notchHitRect = {
      width: Number(rect.width) || 184,
      height: Number(rect.height) || 32,
      topOffset: Math.max(0, Number(rect.topOffset) || 0),
      scale: Number(rect.scale) > 0 ? Number(rect.scale) : 1,
      interactive: rect.interactive !== false,
      trackEyes: rect.trackEyes !== false,
    };
    if (!notchHitRect.interactive) {
      if (lastNotchHovered) {
        lastNotchHovered = false;
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('bubob:notch:hover', false);
        }
      }
      setMainWindowIgnoreMouse(true);
    }
  });

  ipcMain.handle('bubob:window:always-on-top', (_evt, enabled: boolean) => {
    settings.alwaysOnTop = enabled;
    storage.saveSettings(settings);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setAlwaysOnTop(enabled, 'screen-saver');
    }
    return enabled;
  });

  ipcMain.handle('bubob:window:snap-top-center', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const b = getTopCenterBounds();
    mainWindow.setPosition(b.x, b.y);
  });

  ipcMain.on('bubob:window:drag-by', (_evt, dx: number, dy: number) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const [cx, cy] = mainWindow.getPosition();
    mainWindow.setPosition(Math.round(cx + dx), Math.round(cy + dy));
  });

  ipcMain.on('bubob:app:quit', () => app.quit());
}

async function bootstrap(): Promise<void> {
  // Seamless migration: copy legacy nexo-data into bubob-data if bubob-data doesn't exist yet
  const userData = app.getPath('userData');
  const bubobDataDir = path.join(userData, 'bubob-data');
  const legacyDataDir = path.join(userData, 'nexo-data');
  if (!fs.existsSync(bubobDataDir) && fs.existsSync(legacyDataDir)) {
    try {
      fs.cpSync(legacyDataDir, bubobDataDir, { recursive: true });
    } catch {
      // Fall back to fresh directory
    }
  }

  storage = new LocalStorageService(bubobDataDir);
  settings = storage.loadSettings();

  const desktopRoot = path.resolve(__dirname, '../..');
  autoStartService = new WindowsAutoStartService(desktopRoot);
  settings.autoStart = autoStartService.isEnabled();

  winHelper = new WinHelperBridge();
  winHelper.start();

  codingTracker = new CodingTracker(storage, settings.trackedProcesses, settings.idleThresholdSec);
  wakaTime = new WakaTimeService();
  aiTracker = new AiTokenTracker(storage, settings);
  lyricsService = new LyricsService();
  genreLookup = new GenreLookupService((trackKey, genre) => {
    if (latestMedia.active && buildTrackGenreKey(latestMedia) === trackKey && latestMedia.genre !== genre) {
      latestMedia = { ...latestMedia, genre };
      pushSnapshotToUi();
      if (apiServer && apiServer.getConnectedCount() > 0) {
        apiServer.broadcast('media', latestMedia);
      }
    }
  });

  clipboardHistory = new ClipboardHistoryService(storage, () => {
    pushSnapshotToUi();
  });

  notificationCenter = new NotificationCenterService(
    storage,
    () => {
      pushSnapshotToUi();
      apiServer?.broadcast('notifications', notificationCenter.getNotifications());
      apiServer?.broadcast('reminders', notificationCenter.getReminders());
    },
    (notif) => {
      if (!latestSystemQuick.focusAssist && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('bubob:notification:alert', notif);
      }
    },
  );

  widgetData = new WidgetDataService(storage, () => {
    pushSnapshotToUi();
  });

  agentMonitor = new AgentMonitorService(undefined, (completedSession) => {
    notificationCenter.pushNotification({
      title: `${completedSession.label} finished`,
      body: completedSession.latestSummary,
      source: 'agent',
    });
    pushSnapshotToUi();
    apiServer?.broadcast('agent_completed', completedSession);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('bubob:agent:completed', completedSession);
    }
  });
  agentMonitor.poll();

  agentRunner = new AgentRunnerService(
    (runs) => pushAgentRuns(runs),
    (run) => {
      const last = [...run.lines].reverse().find((l) => l.kind === 'result' || l.kind === 'text' || l.kind === 'error');
      notificationCenter.pushNotification({
        title: `${CLI_LABEL[run.cli]} ${run.status === 'done' ? 'finished' : run.status === 'stopped' ? 'stopped' : 'hit a problem'}`,
        body: last?.text ?? run.prompt,
        source: 'agent',
      });
      pushSnapshotToUi();
    },
  );

  agentApprovals = new AgentApprovalService((pending) => {
    pushSnapshotToUi();
    apiServer?.broadcast('approvals', pending);
  });

  fileTransfer = new FileTransferService(storage, undefined, (files, latestIncoming) => {
    pushSnapshotToUi();
    apiServer?.broadcast('files', files);
    if (latestIncoming && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('bubob:file:incoming', latestIncoming);
    }
  });

  fileExplorer = new FileExplorerService();
  screenshotSync = new ScreenshotSyncService(storage, undefined, (shots, latest) => {
    pushSnapshotToUi();
    apiServer?.broadcast('screenshots', shots);
    if (latest && latest.source === 'phone' && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('bubob:screenshot:incoming', latest);
    }
  });
  antigravityMemory = new AntigravityMemoryService();
  meetingNotes = new MeetingNotesService(storage, settings, undefined, antigravityMemory);
  meetingNotes.setChangeListener(() => {
    pushSnapshotToUi();
    apiServer?.broadcast('meetings', meetingNotes.list());
  });
  monevBridge = new MonevBridgeService((monevState) => {
    pushSnapshotToUi();
    apiServer?.broadcast('monev', monevState);
  }, storage.getDataDir());

  pomodoro = new PomodoroService((state) => {
    pushSnapshotToUi();
    apiServer?.broadcast('pomodoro', state);
  });

  shutdownTimer = new ShutdownTimerService(
    async (action) => {
      await winHelper.executePower(action);
    },
    (state) => {
      pushSnapshotToUi();
      apiServer?.broadcast('shutdown_timer', state);
    },
  );

  auth = new AuthService(storage);

  const systemAdapter: RemoteSystemAdapter = {
    getAudioState: () => winHelper.getAudioState(),
    setMasterVolume: (v, m) => winHelper.setMasterVolume(v, m),
    setAppVolume: (pid, v, m) => winHelper.setAppVolume(pid, v, m),
    getAudioDevices: () => winHelper.getAudioDevices(),
    setDefaultAudioDevice: (id) => winHelper.setDefaultAudioDevice(id),
    getMicState: async () => {
      const raw = await winHelper.getMicState();
      return { ...raw, callStartedAt: raw.inUse ? (latestMic.callStartedAt ?? Date.now()) : null };
    },
    setMicState: async (opts) => {
      const raw = await winHelper.setMicState(opts);
      return { ...raw, callStartedAt: raw.inUse ? (latestMic.callStartedAt ?? Date.now()) : null };
    },
    getBrightness: () => winHelper.getBrightness(),
    setBrightness: (b) => winHelper.setBrightness(b),
    getTopProcesses: (limit) => winHelper.getTopProcesses(limit),
    moveMouse: (dx, dy) => winHelper.moveMouse(dx, dy),
    clickMouse: (btn, act) => winHelper.clickMouse(btn, act),
    scrollMouse: (dy, dx) => winHelper.scrollMouse(dy, dx),
    mediaAction: (act) => winHelper.controlMediaSmart(act),
    typeText: (txt) => winHelper.typeText(txt),
    sendKeyCombo: (combo) => winHelper.sendKeyCombo(combo),
    executePower: (action) => winHelper.executePower(action),
    captureScreenshotJpeg: (w, q) => captureScreenJpegElectron(w, q),
    pickColorAtCursor: () => winHelper.pickColorAtCursor(),
    setPowerMode: (mode) => winHelper.setPowerMode(mode),
    openSettingsUri: (uri) => winHelper.openSettingsUri(uri),
    listWaveOutDevices: () => winHelper.listWaveOutDevices(),
    voiceStart: (sr, dev, gain) => winHelper.voiceStart(sr, dev, gain),
    voiceChunk: (pcm, gain) => winHelper.voiceChunk(pcm, gain),
    voiceSetGain: (gain) => winHelper.voiceSetGain(gain),
    voiceStop: () => winHelper.voiceStop(),
    readClipboard: () => clipboard.readText(),
    writeClipboard: (text) => clipboard.writeText(text),
    openExternalUrl: (url) => shell.openExternal(url),
    openLocalPath: async (p) => {
      const err = await shell.openPath(p);
      if (err) throw new Error(err);
    },
    setCursorAbs: (nx, ny) => setCursorAbs(nx, ny),
    getCursorNormalized: () => getCursorNormalized(),
  };

  let lastVoiceUiPush = 0;
  // Windows toolkit services — all idle until used.
  timers = new TimerService(
    (list) => {
      pushSnapshotToUi();
      apiServer?.broadcast('timers', list);
    },
    (done) => {
      notificationCenter.pushNotification({ title: `${done.label} is done`, body: formatMinutes(done.durationSec), source: 'reminder' });
    },
  );
  downloads = new DownloadWatcher(
    (list) => {
      pushSnapshotToUi();
      apiServer?.broadcast('downloads', list);
    },
    (name) => notificationCenter.pushNotification({ title: 'Download finished', body: name, source: 'file' }),
  );
  downloads.start();
  ports = new PortService();
  winget = new WingetService((state) => {
    if (controlWindow && !controlWindow.isDestroyed()) controlWindow.webContents.send('bubob:winget', state);
  });
  commands = new CommandService({
    actions: commandActions,
    clipboard: () => clipboardHistory.getState(),
    copyText: (text) => clipboard.writeText(text),
    pasteText: (text) => pasteText(text),
    copyClipboardItem: (id) => {
      const item = clipboardHistory.getState().items.find((i) => i.id === id);
      if (!item) return false;
      if (item.kind === 'image' && item.imageDataUrl) clipboard.writeImage(nativeImage.createFromDataURL(item.imageDataUrl));
      else clipboard.writeText(item.text);
      return true;
    },
    openUrl: (url) => shell.openExternal(url),
    openPath: (p) => shell.openPath(p),
    startTimer: (minutes, label) => {
      const t = timers.start(minutes, label);
      return `${t.label} started`;
    },
    killPort: async (port) => {
      const stopped = await ports.killPort(port);
      return stopped.length ? `Stopped ${stopped.map((s) => s.process).join(', ')} on port ${port}` : `Nothing is using port ${port}`;
    },
    translate: async (text) => {
      const res = await askVisionModel({
        question:
          'Translate the text below. If it is Indonesian, translate it to English; otherwise translate it to Indonesian. ' +
          'Reply with only the translation, keeping the tone and formatting.\n\n' + text,
        screenshotJpegBase64: null,
        settings,
      });
      return res.answer.trim();
    },
    askAgent: async (text) => {
      const cwd = AgentRunnerService.resolveCwd(undefined, getEffectiveAgentWorkspaces());
      agentRunner.run(settings.defaultAgentCli, text, cwd);
      return 'Sent — watch it in the notch AI tab';
    },
    agentLabel: () => CLI_LABEL[settings.defaultAgentCli] ?? 'AI',
  });

  apiServer = new RemoteApiServer({
    auth,
    aiTracker,
    agentMonitor,
    agentApprovals,
    fileTransfer,
    fileExplorer,
    clipboardHistory,
    notifications: notificationCenter,
    widgets: widgetData,
    meetings: meetingNotes,
    screenshots: screenshotSync,
    monevBridge,
    agentRunner,
    pomodoro,
    shutdownTimer,
    system: systemAdapter,
    getSettings: () => settings,
    getAgentWorkspaces: () => getEffectiveAgentWorkspaces(),
    onUpdateSettings: (partial) => {
      settings = { ...settings, ...partial };
      storage.saveSettings(settings);
      aiTracker.updateSettings(settings);
      meetingNotes.updateSettings(settings);
      pushSnapshotToUi();
      return settings;
    },
    onPhoneScreenshotBuffer: (buf, name, mimeType) => {
      const img = nativeImage.createFromBuffer(buf);
      const ext = (mimeType || '').includes('jpeg') || (mimeType || '').includes('jpg') ? 'jpg' : 'png';
      const thumb = img.isEmpty() ? '' : makeThumbnailDataUrl(img);
      const item = screenshotSync.recordFromBuffer({
        buffer: buf,
        source: 'phone',
        name,
        ext,
        thumbnailDataUrl: thumb,
      });
      let copied = false;
      if (!img.isEmpty()) {
        // Mark clipboard image hash so clipboard watcher doesn't re-sync it back as a PC shot
        screenshotSync.markHashSeen(img.toPNG());
        clipboard.writeImage(img);
        copied = true;
        if (thumb) clipboardHistory.recordImageDataUrl(thumb);
      }
      notificationCenter.pushNotification({
        title: 'Screenshot from phone',
        body: copied ? 'Ready to paste (Ctrl+V)' : (name || 'Saved to Bubob Screenshots'),
        source: 'file',
      });
      return { item, copied };
    },
    onStandbyToggle: (active) => setStandbyWindowActive(active),
    getSnapshot: () => buildSnapshot(),
    getRelayQrFields: () => relay?.qrFields() ?? null,
    onAudioUpdated: (audio) => {
      sendHud(diffAudioHud(latestAudio, audio));
      latestAudio = audio;
      pushSnapshotToUi();
    },
    onMicUpdated: (mic) => {
      latestMic = mic;
      pushSnapshotToUi();
    },
    onVoiceStateChanged: (voice) => {
      latestVoice = voice;
      const now = Date.now();
      if (!voice.active || now - lastVoiceUiPush >= 90) {
        lastVoiceUiPush = now;
        pushSnapshotToUi();
      }
    },
    onColorPicked: (color) => {
      latestColorPick = color;
      clipboardHistory.recordText(color.hex);
      pushSnapshotToUi();
    },
    onBrightnessUpdated: (b) => {
      sendHud(diffBrightnessHud(latestBrightness, b));
      latestBrightness = b;
      pushSnapshotToUi();
    },
    onMediaAction: () => refreshMediaNow(),
    onClientCountChanged: () => {
      pushSnapshotToUi();
    },
    onKeepAwake: (minutes) => applyKeepAwake(minutes),
    timers: {
      start: (minutes, label) => timers.start(minutes, label),
      pause: (id, paused) => timers.pause(id, paused),
      cancel: (id) => timers.cancel(id),
    },
    onPrivacyBlur: (on) => setPrivacyBlur(on),
    ports: { list: () => ports.list(), kill: (pid) => ports.kill(pid) },
    commands: { list: () => commands.phoneActions(), run: (id) => commands.runAction(id) },
  });

  await apiServer.start(settings.serverPort);

  // Internet relay: the phone reaches this PC from anywhere through the owner's Supabase, sealed end to end.
  settings.relay = sanitizeRelay(settings.relay);
  relay = new RelayService({
    dataDir: storage.getDataDir(),
    pcName: () => os.hostname(),
    getConfig: () => settings.relay,
    verifyToken: (token) => Boolean(auth.verifyToken(token)),
    pairWithPin: (pin, deviceName) => auth.exchangePinForToken(pin, deviceName),
    attachVirtualClient: (send) => apiServer.attachVirtualClient(send),
    localBaseUrl: () => `http://127.0.0.1:${apiServer.getPort() || settings.serverPort}`,
    onStatus: () => pushSnapshotToUi(),
  });
  relay.start();

  // Resume Keep Awake across restarts (indefinite, or the time that was left).
  if (settings.keepAwakeUntil === 0) applyKeepAwake(0);
  else if (settings.keepAwakeUntil && settings.keepAwakeUntil > Date.now()) {
    applyKeepAwake(Math.ceil((settings.keepAwakeUntil - Date.now()) / 60_000));
  } else if (settings.keepAwakeUntil) applyKeepAwake(null);

  setupIpc();

  mainWindow = createDynamicIslandWindow();
  tray = createTrayIcon();
  syncWidgetOverlayWindow();
  const startSection = sectionFromArgv(process.argv);
  if (startSection) openControlCenter(startSection);
  if (process.argv.includes('--command-bar')) setTimeout(() => toggleCommandBar(), 1500);

  // Global shortcuts: Ask Bubob (Alt+Shift+B & legacy Alt+Shift+N) and Global Mic Mute (Ctrl+Alt+M)
  const openAskOverlay = () => {
    const win = ensureMainWindow();
    win.show();
    win.focus();
    setMainWindowIgnoreMouse(false);
    win.webContents.send('bubob:ui:open-ask');
  };
  for (const accel of ['Alt+Shift+B', 'Alt+Shift+N']) {
    try { globalShortcut.register(accel, openAskOverlay); } catch { /* ignore */ }
  }
  try {
    globalShortcut.register('Control+Alt+M', () => {
      void toggleGlobalMicMute();
    });
  } catch { /* ignore */ }
  try {
    for (const [accel, fn] of [
      [settings.toolkit.commandBarHotkey || 'Alt+Space', () => toggleCommandBar()],
      [settings.toolkit.privacyHotkey || 'Control+Alt+P', () => setPrivacyBlur()],
      ...(settings.toolkit.pastePlainHotkey ? ([['Control+Alt+V', () => void pastePlain()]] as const) : []),
    ] as Array<[string, () => void]>) {
      try {
        globalShortcut.register(accel, fn);
      } catch {
        // another app owns this shortcut
      }
    }
    globalShortcut.register('Control+Alt+L', () => {
      setStandbyWindowActive();
    });
  } catch { /* ignore */ }

  // Initial background widget data fetches
  void widgetData.refreshWeather(settings.weatherCity);
  void widgetData.refreshCurrency();
  void widgetData.pingSites();
  if (settings.calendarIcsUrl) {
    void notificationCenter.syncIcsUrl(settings.calendarIcsUrl);
  }

  // Resurface Bubob Notch immediately upon returning from Windows Lock Screen (Win+L)
  powerMonitor.on('unlock-screen', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (settings.alwaysOnTop) {
        mainWindow.setAlwaysOnTop(true, 'screen-saver');
      }
      mainWindow.showInactive();
      pushSnapshotToUi();
    }
  });

  // Refresh the Supabase Relay socket after laptop sleep/wake so half-open sockets never linger.
  powerMonitor.on('resume', () => {
    if (settings.relay.enabled) {
      setTimeout(() => relay?.restart(), 1500);
    }
  });

  // Polling Loop 1: Active window, Screen Time, Live AI Agents, Auto-Standby Idle, Reminders (every 3s)
  let lastFeedKey = '';
  let lastCodingKey = '';
  let lastAgentsKey = '';
  let autoStandbyArmed = true;
  const prayerNotified = new Set<string>();
  let lastPrayerNext: PrayerTimesState['next'] = null;
  setInterval(async () => {
    try {
      notificationCenter.tick();
      // Prayer reminder: announce only when the prayer time actually arrives (no 10-minute countdown).
      const prayer = currentPrayerState();
      if (prayer?.next) {
        const { at } = prayer.next;
        // Once a prayer's time arrives, `next` rolls forward — announce the prayer that just arrived.
        if (lastPrayerNext && lastPrayerNext.at !== at && Date.now() - lastPrayerNext.at < 5 * 60_000) {
          const nowKey = `${lastPrayerNext.at}:now`;
          if (!prayerNotified.has(nowKey)) {
            prayerNotified.add(nowKey);
            notificationCenter.pushNotification({
              title: `Waktu sholat ${PRAYER_LABEL[lastPrayerNext.name]} telah tiba`,
              body: `${prayer.label} · ${new Date(lastPrayerNext.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}`,
              source: 'system',
            });
          }
        }
        lastPrayerNext = prayer.next;
      }
      const win = await winHelper.getActiveWindow();
      const coding = codingTracker.recordSample(win, 3);
      widgetData.recordScreenTime(3, win.idleMs);

      // Auto-enter Bubob Full-Screen Standby Lock Display on idle (never interrupts fullscreen apps/games)
      if (win.idleMs < 5000) {
        autoStandbyArmed = true;
      } else if (
        autoStandbyArmed &&
        settings.autoStandbyIdleMinutes > 0 &&
        !latestSystemQuick.isFullscreen &&
        !(standbyWindow && !standbyWindow.isDestroyed()) &&
        win.idleMs >= settings.autoStandbyIdleMinutes * 60_000
      ) {
        autoStandbyArmed = false;
        setStandbyWindowActive(true);
      }

      const agents = agentMonitor.poll();
      const hasPhone = apiServer.getConnectedCount() > 0;
      const agentsKey = agents.map((a) => `${a.id}:${a.status}:${a.updatedAt}`).join('|');
      const feed = agentMonitor.getFeed();
      const v = feed.vibecode;
      const feedKey = `${feed.sessionId}:${feed.lines.length}:${feed.lines[feed.lines.length - 1]?.text ?? ''}:${v?.focus ?? ''}:${v?.steps.map((s) => s.status).join(',') ?? ''}:${v?.latestDiff?.fileName ?? ''}:${v?.totalAdded ?? 0}:${v?.latestCommand?.status ?? ''}`;

      if (hasPhone) {
        const codingKey = `${coding.isCodingNow}:${coding.activeApp}:${coding.activeProject}:${Math.floor(coding.todaySeconds / 15)}`;
        if (codingKey !== lastCodingKey) {
          lastCodingKey = codingKey;
          apiServer.broadcast('coding', coding);
        }
        if (agentsKey !== lastAgentsKey) {
          lastAgentsKey = agentsKey;
          apiServer.broadcast('agents', agents);
        }
        if (feedKey !== lastFeedKey) {
          lastFeedKey = feedKey;
          apiServer.broadcast('agent_feed', feed);
        }
      } else {
        lastAgentsKey = agentsKey;
        lastFeedKey = feedKey;
      }
    } catch {
      // win-helper busy/restarting
    }
  }, 3000);

  // Cursor hit-box & eye-gaze watcher (80ms): replaces Windows `{ forward: true }` (`WH_MOUSE_LL`).
  // Uses a single ~2us GetCursorPos read — zero OS mouse hook, zero cursor stutter, zero flicker.
  let cursorTick = 0;
  let lastGazeX = 0;
  let lastGazeY = 0;
  let leaveIgnoreTimer: NodeJS.Timeout | null = null;
  setInterval(() => {
    if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible()) return;
    cursorTick++;
    const cursor = screen.getCursorScreenPoint();
    const bounds = mainWindow.getBounds();
    const inside = isPointInNotchHitRect(cursor, bounds, notchHitRect, lastNotchHovered ? 18 : 10);

    if (inside !== lastNotchHovered) {
      lastNotchHovered = inside;
      if (leaveIgnoreTimer) {
        clearTimeout(leaveIgnoreTimer);
        leaveIgnoreTimer = null;
      }
      if (inside) {
        setMainWindowIgnoreMouse(false);
        mainWindow.webContents.send('bubob:notch:hover', true);
      } else {
        mainWindow.webContents.send('bubob:notch:hover', false);
        leaveIgnoreTimer = setTimeout(() => {
          leaveIgnoreTimer = null;
          if (!lastNotchHovered) setMainWindowIgnoreMouse(true);
        }, 70);
      }
    }

    // Piggyback eye gaze (~240ms) only when collapsed & awake — zero renderer polling loop.
    if (
      cursorTick % 3 === 0 &&
      notchHitRect.trackEyes &&
      settings.notchModules.eyesFollowCursor &&
      settings.useMascot &&
      !latestSystemQuick.isFullscreen
    ) {
      const dx = cursor.x - (bounds.x + bounds.width / 2);
      const dy = cursor.y - (bounds.y + 16);
      const nx = Math.round(Math.max(-1, Math.min(1, dx / 520)) * 100) / 100;
      const ny = Math.round(Math.max(-1, Math.min(1, (dy - 40) / 360)) * 100) / 100;
      if (Math.abs(nx - lastGazeX) >= 0.08 || Math.abs(ny - lastGazeY) >= 0.08) {
        lastGazeX = nx;
        lastGazeY = ny;
        mainWindow.webContents.send('bubob:cursor-gaze', { x: nx, y: ny });
      }
    }
  }, 80);

  // Polling Loop 2: Clipboard History Watcher (every 1.8s — skipped completely when OS clipboard sequence number hasn't changed!)
  let lastClipText = '';
  let lastClipFile = '';
  let lastHandledClipboardSeq = -1;
  let lastImageFingerprint = '';
  setInterval(() => {
    try {
      if (latestClipboardSeq > 0 && latestClipboardSeq === lastHandledClipboardSeq) {
        return;
      }
      const seqSnapshot = latestClipboardSeq;
      const formats = clipboard.availableFormats();
      if (process.platform === 'win32' && clipboard.has('FileNameW')) {
        const rawBuf = clipboard.readBuffer('FileNameW');
        const filePath = rawBuf.toString('ucs2').replace(/\0+$/, '').trim();
        lastHandledClipboardSeq = seqSnapshot;
        if (filePath && filePath !== lastClipFile) {
          lastClipFile = filePath;
          clipboardHistory.recordText(filePath);
          return;
        }
      }
      let txt = clipboard.readText();
      if (txt && txt.trim()) {
        if (txt !== lastClipText) {
          // Zenith's URL cleaner: a copied link loses its utm_/fbclid/… trackers before you paste it.
          const cleaned = settings.toolkit.cleanUrls ? cleanUrl(txt) : null;
          if (cleaned) {
            clipboard.writeText(cleaned);
            txt = cleaned;
          }
          lastClipText = txt;
          clipboardHistory.recordText(txt);
        }
        lastHandledClipboardSeq = seqSnapshot;
        return;
      }
      // Only decode clipboard image if OS actually advertises an image format (prevents constant PNG re-encoding lag)
      const hasImageFormat = formats.some((f) => /image\/|png|jpeg|bmp|dib/i.test(f));
      if (!hasImageFormat) {
        lastHandledClipboardSeq = seqSnapshot;
        return;
      }
      const img = clipboard.readImage();
      lastHandledClipboardSeq = seqSnapshot;
      if (!img.isEmpty()) {
        // Fast pre-check before expensive synchronous libpng encoding (`img.toPNG()`).
        const sz = img.getSize();
        const bmp = img.toBitmap();
        const mid = bmp.length >> 1;
        const fp = `${sz.width}x${sz.height}:${bmp.length}:${bmp.subarray(0, 16).toString('hex')}:${bmp.subarray(mid, mid + 16).toString('hex')}`;
        if (fp === lastImageFingerprint) return;
        lastImageFingerprint = fp;
        const pngBuf = img.toPNG();
        if (pngBuf.length > 0 && !screenshotSync.hasHash(pngBuf)) {
          const resized = sz.width > 420 ? img.resize({ width: 420 }) : img;
          clipboardHistory.recordImageDataUrl(resized.toDataURL());
          screenshotSync.recordFromBuffer({
            buffer: pngBuf,
            source: 'pc',
            ext: 'png',
            thumbnailDataUrl: makeThumbnailDataUrl(img),
          });
        }
      }
    } catch {
      // ignore clipboard lock contention
    }
  }, 1800);

  // Polling Loop 3: Telemetry, Media + Synced Lyrics, Mic/Call state, System Quick (every 3s)
  // Demand-driven: skips heavy process/NIC/WMI/audio-device scans unless a phone, Control Center, Standby, Overlay, or Fullscreen Game Strip needs them!
  let tickCount = 0;
  let lastMediaKey = '';
  let lastLyricsKey = '';
  let lastMicKey = '';
  let lastQuickKey = '';
  setInterval(async () => {
    tickCount++;
    try {
      const hasPhone = apiServer.getConnectedCount() > 0;
      const hasRichUi =
        hasPhone ||
        Boolean(controlWindow && !controlWindow.isDestroyed() && controlWindow.isVisible()) ||
        Boolean(standbyWindow && !standbyWindow.isDestroyed() && standbyWindow.isVisible()) ||
        Boolean(overlayWindow && !overlayWindow.isDestroyed() && overlayWindow.isVisible());
      const needsTelemetry = hasRichUi || latestSystemQuick.isFullscreen;

      let changedForNotch = false;

      if (needsTelemetry) {
        const tel = await winHelper.getTelemetry();
        sendHud(diffBatteryHud(latestTelemetry, tel));
        latestTelemetry = tel;
      } else if (tickCount % 5 === 1) {
        // Light battery-only/telemetry check every 15s when completely idle on desktop
        const tel = await winHelper.getTelemetry();
        sendHud(diffBatteryHud(latestTelemetry, tel));
        latestTelemetry = tel;
      }

      const rawMedia = await winHelper.getNowPlaying();
      const media = genreLookup ? genreLookup.attachAndResolve(rawMedia) : rawMedia;
      const mediaKey = `${media.active}:${media.status}:${media.title}:${media.artist}:${media.genre ?? ''}:${Math.floor(media.positionSec / 3)}`;
      latestMedia = media;
      const lyrics = lyricsService.updateForMedia(media);
      const lyricsKey = `${lyrics.trackKey}:${lyrics.activeLineIndex}:${lyrics.activeLineText}`;
      if (mediaKey !== lastMediaKey) {
        lastMediaKey = mediaKey;
        changedForNotch = true;
        if (hasPhone) apiServer.broadcast('media', latestMedia);
      }
      if (lyricsKey !== lastLyricsKey) {
        lastLyricsKey = lyricsKey;
        changedForNotch = true;
        if (hasPhone) apiServer.broadcast('lyrics', lyrics);
      }

      if (tickCount % 2 === 1) {
        const micRaw = await winHelper.getMicState();
        latestMic = {
          ...micRaw,
          callStartedAt: micRaw.inUse ? (latestMic.callStartedAt ?? Date.now()) : null,
        };
        const micKey = `${latestMic.muted}:${latestMic.inUse}:${latestMic.volume}`;
        if (micKey !== lastMicKey) {
          lastMicKey = micKey;
          changedForNotch = true;
          if (hasPhone) apiServer.broadcast('mic', latestMic);
        }
      }

      if (tickCount % 3 === 1) {
        const sysQuick = await winHelper.getSystemQuickState();
        latestSystemQuick = { ...sysQuick, focusAssist: latestSystemQuick.focusAssist };
        const quickKey = `${sysQuick.isFullscreen}:${sysQuick.fullscreenApp ?? ''}:${sysQuick.powerMode}`;
        if (quickKey !== lastQuickKey) {
          lastQuickKey = quickKey;
          changedForNotch = true;
        }
        if (hasRichUi) {
          latestProcesses = await winHelper.getTopProcesses(6);
        }
      }

      if (hasRichUi && tickCount % 6 === 1) {
        const [bright, devices, waveOuts] = await Promise.all([
          winHelper.getBrightness(),
          winHelper.getAudioDevices(),
          winHelper.listWaveOutDevices(),
        ]);
        sendHud(diffBrightnessHud(latestBrightness, bright));
        latestBrightness = bright;
        latestAudioDevices = devices;
        latestWaveOutDevices = waveOuts;
      }

      if (hasRichUi || changedForNotch || latestSystemQuick.isFullscreen) {
        pushSnapshotToUi();
      }
      if (hasPhone) {
        apiServer.broadcast('telemetry', latestTelemetry);
      }
    } catch {
      // Ignore transient poll errors
    }
  }, 3000);

  // Polling Loop 3b: Ultra-fast master volume watcher for the notch HUD (every 1.2s).
  // Skips expensive per-app COM audio session & Process.GetProcessById enumeration unless a phone or Control Center is open!
  let audioPollInFlight = false;
  let audioTick = 0;
  let lastAudioKey = '';
  setInterval(async () => {
    if (audioPollInFlight) return;
    audioPollInFlight = true;
    try {
      const hasPhone = apiServer.getConnectedCount() > 0;
      const ccOpen = Boolean(controlWindow && !controlWindow.isDestroyed() && controlWindow.isVisible());
      const wantApps = (hasPhone || ccOpen) && audioTick % 4 === 0;
      const audio = await winHelper.getAudioState(wantApps);
      sendHud(diffAudioHud(latestAudio, audio));
      latestAudio = wantApps ? audio : { ...audio, apps: latestAudio.apps };
      audioTick++;
      if (wantApps && hasPhone) {
        const audioKey = `${audio.masterVolume}:${audio.masterMuted}:${audio.apps.length}`;
        if (audioKey !== lastAudioKey) {
          lastAudioKey = audioKey;
          apiServer.broadcast('audio', latestAudio);
        }
      }
    } catch {
      // win-helper busy
    } finally {
      audioPollInFlight = false;
    }
  }, 1200);

  // Polling Loop 3c: Caps Lock pill + OS clipboard sequence counter (one cheap Win32 call).
  let lastCaps: boolean | null = null;
  let capsInFlight = false;
  let capsTick = 0;
  setInterval(async () => {
    capsTick++;
    const wantCaps = settings.notchModules.hudCapsLock !== false;
    if (!wantCaps) {
      lastCaps = null;
      // Still refresh clipboardSeq every ~1.8s so Clipboard Watcher skips unchanged clipboards at zero cost.
      if (capsTick % 3 !== 0) return;
    }
    if (capsInFlight) return;
    capsInFlight = true;
    try {
      const keys = await winHelper.getLockKeys();
      if (typeof keys.clipboardSeq === 'number' && keys.clipboardSeq > 0) {
        latestClipboardSeq = keys.clipboardSeq;
      }
      if (wantCaps) {
        sendHud(diffCapsLockHud(lastCaps, Boolean(keys.capsLock)));
        lastCaps = Boolean(keys.capsLock);
      }
    } catch {
      // helper not running yet
    } finally {
      capsInFlight = false;
    }
  }, 600);

  // Polling Loop 3d: live equalizer. Runs ONLY while music is playing and the notch is visible (not in game strip),
  // ~6.7 Hz, and the level goes straight to the notch DOM (never into the snapshot).
  let peakInFlight = false;
  let peakWasActive = false;
  setInterval(async () => {
    const active =
      settings.notchModules.liveEqualizer !== false &&
      latestMedia.active &&
      latestMedia.status === 'playing' &&
      !latestSystemQuick.isFullscreen &&
      Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible());
    if (!active) {
      if (peakWasActive && mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('bubob:audio-level', null);
      peakWasActive = false;
      return;
    }
    if (peakInFlight) return;
    peakInFlight = true;
    try {
      const p = await winHelper.getAudioPeak();
      if (p.ok && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('bubob:audio-level', { left: p.left, right: p.right });
        peakWasActive = true;
      }
    } catch {
      // ignore
    } finally {
      peakInFlight = false;
    }
  }, 150);

  // Polling Loop 4: AI logs & Site Monitors (every 30s)
  setInterval(async () => {
    try {
      const ai = await aiTracker.refreshAsync();
      await widgetData.pingSites();
      pushSnapshotToUi();
      if (apiServer.getConnectedCount() > 0) apiServer.broadcast('ai', ai);
    } catch {
      // Ignore
    }
  }, 30_000);

  // WakaTime Sync: initial sync 3s after boot, then every 5 minutes (reads ~/.wakatime.cfg automatically)
  setTimeout(() => void syncWakaTimeNow(), 3000);
  setInterval(() => void syncWakaTimeNow(), 5 * 60 * 1000);

  // Polling Loop 5: Weather, Currency, Calendar ICS & Antigravity Memory Index (every 15m)
  setInterval(() => {
    antigravityMemory.refreshIndex();
    void widgetData.refreshWeather(settings.weatherCity);
    void widgetData.refreshCurrency();
    if (settings.calendarIcsUrl) {
      void notificationCenter.syncIcsUrl(settings.calendarIcsUrl);
    }
  }, 15 * 60 * 1000);
}

const CONTROL_SECTIONS: ControlSection[] = [
  'overview', 'agents', 'monev', 'brief', 'widgets', 'clipboard', 'shelf', 'tools', 'system', 'phone', 'notch', 'settings',
];

/** `--control=notch` → open the Control Center on that section. */
function sectionFromArgv(argv: string[]): ControlSection | undefined {
  const raw = argv.find((a) => a.startsWith('--control='))?.slice('--control='.length);
  return CONTROL_SECTIONS.find((s) => s === raw);
}

/**
 * `--gallery=out.png`: render every notch state offscreen with mock data, save a PNG, quit.
 * Never starts the API server or win-helper, so it is safe on any dev machine.
 */
async function renderDesignGallery(outFile: string): Promise<void> {
  // `--gallery-page=standby-gallery` renders another preview route; `--gallery-size=1600x900` resizes.
  const page = process.argv.find((a) => a.startsWith('--gallery-page='))?.slice('--gallery-page='.length) || 'gallery';
  const size = process.argv.find((a) => a.startsWith('--gallery-size='))?.slice('--gallery-size='.length);
  const [gw, gh] = (size ?? '1240x1000').split('x').map((n) => Number(n) || 0);
  const pageH = gh || 1000;
  const win = new BrowserWindow({
    width: gw || 1240,
    height: pageH,
    show: false,
    backgroundColor: '#0a0a0b',
    webPreferences: {
      offscreen: true,
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  await new Promise<void>((resolve) => {
    win.webContents.once('did-finish-load', () => resolve());
    loadRendererUrl(win, page);
  });
  await new Promise((r) => setTimeout(r, 2500)); // let spring morphs settle
  // Offscreen windows are clamped to the display height, so capture page by page.
  const total: number = await win.webContents.executeJavaScript('document.documentElement.scrollHeight');
  const base = path.resolve(outFile).replace(/\.png$/i, '');
  for (let i = 0, y = 0; y < total; i++, y += pageH) {
    await win.webContents.executeJavaScript(`window.scrollTo(0, ${y})`);
    await new Promise((r) => setTimeout(r, 350));
    const image = await win.webContents.capturePage();
    fs.writeFileSync(`${base}-${i + 1}.png`, image.toPNG());
  }
  app.exit(0);
}

const galleryArg = process.argv.find((a) => a.startsWith('--gallery='));

if (galleryArg) {
  app.whenReady().then(() => void renderDesignGallery(galleryArg.slice('--gallery='.length)));
} else {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
  } else {
    app.on('second-instance', (_evt, argv) => {
      // Launching Bubob again = "show me the app": reveal (or recreate) the notch and open the Control Center.
      const win = ensureMainWindow();
      if (!win.isVisible()) win.showInactive();
      openControlCenter(sectionFromArgv(argv));
    });
    app.whenReady().then(() => void bootstrap());
  }
}

app.on('before-quit', () => {
  if (galleryArg) return;
  agentRunner?.stopAll();
  relay?.stop();
  timers?.dispose();
  downloads?.stop();
  globalShortcut.unregisterAll();
  codingTracker?.flush();
  widgetData?.flush();
  pomodoro?.dispose();
  shutdownTimer?.dispose();
  void apiServer?.stop();
  winHelper?.dispose();
});

app.on('window-all-closed', () => {
  // Keep running in tray on Windows
});

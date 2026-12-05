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
  screen,
  shell,
  Tray,
} from 'electron';
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import QRCode from 'qrcode';
import {
  AppSettings,
  AudioDevicesState,
  AudioState,
  BrightnessState,
  ColorPickResult,
  HubSnapshot,
  MediaNowPlaying,
  MicState,
  PomodoroPhase,
  PowerAction,
  ProcessInfo,
  SystemQuickState,
  TelemetryData,
  TransferFileItem,
  VoiceIntercomState,
  WaveOutDevice,
} from '../shared/types';
import { RemoteApiServer, RemoteSystemAdapter } from './server/apiServer';
import { AuthService, getLanAddresses } from './server/auth';
import { AgentApprovalService } from './services/agentApprovalService';
import { AgentMonitorService } from './services/agentMonitorService';
import { AiTokenTracker } from './services/aiTokenTracker';
import { AntigravityMemoryService } from './services/antigravityMemoryService';
import { WindowsAutoStartService } from './services/autoStartService';
import { ClipboardHistoryService } from './services/clipboardService';
import { CodingTracker } from './services/codingTracker';
import { FileExplorerService } from './services/fileExplorerService';
import { FileTransferService } from './services/fileTransferService';
import { LyricsService } from './services/lyricsService';
import { MeetingNotesService } from './services/meetingService';
import { MonevBridgeService } from './services/monevBridgeService';
import { NotificationCenterService } from './services/notificationService';
import { PomodoroService } from './services/pomodoroService';
import { askVisionModel } from './services/screenChatService';
import { ScreenshotSyncService } from './services/screenshotSyncService';
import { ShutdownTimerService } from './services/shutdownTimer';
import { LocalStorageService } from './services/storage';
import { WidgetDataService } from './services/widgetDataService';
import { WinHelperBridge } from './services/winHelperBridge';

const ISLAND_CANVAS_WIDTH = 520;
const ISLAND_CANVAS_HEIGHT = 700;

let mainWindow: BrowserWindow | null = null;
let overlayWindow: BrowserWindow | null = null;
let standbyWindow: BrowserWindow | null = null;
let webDrawerWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let storage: LocalStorageService;
let settings: AppSettings;
let autoStartService: WindowsAutoStartService;
let winHelper: WinHelperBridge;
let codingTracker: CodingTracker;
let aiTracker: AiTokenTracker;
let agentMonitor: AgentMonitorService;
let agentApprovals: AgentApprovalService;
let fileTransfer: FileTransferService;
let fileExplorer: FileExplorerService;
let screenshotSync: ScreenshotSyncService;
let clipboardHistory: ClipboardHistoryService;
let notificationCenter: NotificationCenterService;
let widgetData: WidgetDataService;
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
    brand: settings.brand,
  };
}

function pushSnapshotToUi(): void {
  const snap = buildSnapshot();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('bubob:snapshot', snap);
  }
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send('bubob:snapshot', snap);
  }
  if (standbyWindow && !standbyWindow.isDestroyed()) {
    standbyWindow.webContents.send('bubob:snapshot', snap);
  }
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
  win.setIgnoreMouseEvents(true, { forward: true });
  loadRendererUrl(win);
  return win;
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

function createBubobTrayImage(): Electron.NativeImage {
  const w = 32;
  const h = 32;
  const rgba = new Uint8Array(w * h * 4);
  const setPx = (x: number, y: number, r: number, g: number, b: number, a = 255) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const idx = (y * w + x) * 4;
    rgba[idx] = r;
    rgba[idx + 1] = g;
    rgba[idx + 2] = b;
    rgba[idx + 3] = a;
  };

  // Rounded dark glass pill with Ice Cyan (#38BDF8) border & twin eyes
  for (let y = 6; y <= 25; y++) {
    for (let x = 2; x <= 29; x++) {
      const rx = Math.max(0, 10 - x, x - 21);
      const ry = Math.max(0, 14 - y, y - 17);
      const dist = Math.hypot(rx, ry);
      if (dist <= 8.2) {
        if (dist >= 6.6) setPx(x, y, 56, 189, 248, 255); // Ice Cyan ring
        else setPx(x, y, 13, 17, 23, 255); // Smoked obsidian interior
      }
    }
  }
  // Left eye (Ice Cyan) & Right eye (Crisp White)
  for (let y = 12; y <= 19; y++) {
    for (let x = 8; x <= 24; x++) {
      if (Math.hypot(x - 11.5, y - 15.5) <= 2.5) setPx(x, y, 56, 189, 248, 255);
      if (Math.hypot(x - 20.5, y - 15.5) <= 2.5) setPx(x, y, 244, 244, 246, 255);
    }
  }
  return nativeImage.createFromBuffer(encodeRgbaPng(w, h, rgba));
}

function createFileDragImage(): Electron.NativeImage {
  const w = 32;
  const h = 32;
  const rgba = new Uint8Array(w * h * 4);
  const setPx = (x: number, y: number, r: number, g: number, b: number, a = 255) => {
    const idx = (y * w + x) * 4;
    rgba[idx] = r;
    rgba[idx + 1] = g;
    rgba[idx + 2] = b;
    rgba[idx + 3] = a;
  };
  for (let y = 2; y <= 29; y++) {
    for (let x = 4; x <= 27; x++) {
      const border = x <= 5 || x >= 26 || y <= 3 || y >= 28;
      if (border) setPx(x, y, 56, 189, 248, 255);
      else setPx(x, y, 20, 24, 34, 245);
    }
  }
  for (const row of [11, 16, 21]) {
    const endX = row === 21 ? 19 : 22;
    for (let x = 9; x <= endX; x++) {
      setPx(x, row, 244, 244, 246, 255);
      setPx(x, row + 1, 244, 244, 246, 255);
    }
  }
  return nativeImage.createFromBuffer(encodeRgbaPng(w, h, rgba));
}

function createTrayIcon(): Tray {
  const icon = createBubobTrayImage();
  const t = new Tray(icon);
  t.setToolTip(`${settings.brand.appName} — Glass Notch & Phone Deck`);

  const rebuildMenu = () => {
    const menu = Menu.buildFromTemplate([
      { label: `${settings.brand.appName} (Port ${settings.serverPort})`, enabled: false },
      { type: 'separator' },
      {
        label: mainWindow?.isVisible() ? 'Hide Notch' : 'Show Notch',
        click: () => {
          if (!mainWindow) return;
          if (mainWindow.isVisible()) mainWindow.hide();
          else mainWindow.showInactive();
          rebuildMenu();
        },
      },
      {
        label: `Shape: ${settings.islandShape === 'notch' ? 'Notch' : 'Floating Island'}`,
        click: () => {
          settings.islandShape = settings.islandShape === 'notch' ? 'island' : 'notch';
          storage.saveSettings(settings);
          pushSnapshotToUi();
          rebuildMenu();
        },
      },
      {
        label: 'Auto-Retract to Top Edge',
        type: 'checkbox',
        checked: settings.autoRetract,
        click: (item) => {
          settings.autoRetract = item.checked;
          storage.saveSettings(settings);
          pushSnapshotToUi();
          rebuildMenu();
        },
      },
      {
        label: 'Desktop Widget Overlay',
        type: 'checkbox',
        checked: widgetData.getState().overlayEnabled,
        click: (item) => {
          widgetData.setOverlayConfig(item.checked);
          syncWidgetOverlayWindow();
          pushSnapshotToUi();
          rebuildMenu();
        },
      },
      {
        label: 'Always on Top',
        type: 'checkbox',
        checked: settings.alwaysOnTop,
        click: (item) => {
          settings.alwaysOnTop = item.checked;
          storage.saveSettings(settings);
          mainWindow?.setAlwaysOnTop(settings.alwaysOnTop, 'screen-saver');
          rebuildMenu();
        },
      },
      {
        label: 'Start with Windows',
        type: 'checkbox',
        checked: settings.autoStart,
        click: (item) => {
          const status = autoStartService.setEnabled(item.checked);
          settings.autoStart = status.enabled;
          storage.saveSettings(settings);
          pushSnapshotToUi();
          rebuildMenu();
        },
      },
      {
        label: 'Toggle Global Mic Mute (Ctrl+Alt+M)',
        click: () => void toggleGlobalMicMute(),
      },
      {
        label: 'Open Bubob Drop Folder',
        click: () => void shell.openPath(fileTransfer.getDropDir()),
      },
      {
        label: 'Snap to Top Center',
        click: () => {
          if (!mainWindow) return;
          const b = getTopCenterBounds();
          mainWindow.setPosition(b.x, b.y);
        },
      },
      { type: 'separator' },
      { label: 'Quit', click: () => app.quit() },
    ]);
    t.setContextMenu(menu);
  };

  rebuildMenu();
  t.on('click', () => {
    if (!mainWindow) return;
    if (mainWindow.isVisible()) mainWindow.show();
    else mainWindow.showInactive();
  });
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
    latestMedia = await winHelper.getNowPlaying();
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
    };
    if (typeof partial.autoStart === 'boolean' && partial.autoStart !== prevAutoStart) {
      const status = autoStartService.setEnabled(partial.autoStart);
      settings.autoStart = status.enabled;
    }
    storage.saveSettings(settings);
    codingTracker.updateConfig(settings.trackedProcesses, settings.idleThresholdSec);
    aiTracker.updateSettings(settings);
    meetingNotes.updateSettings(settings);
    mainWindow?.setAlwaysOnTop(settings.alwaysOnTop, 'screen-saver');
    if (settings.weatherCity !== prevCity) {
      void widgetData.refreshWeather(settings.weatherCity);
    }
    if (settings.calendarIcsUrl !== prevIcs) {
      void notificationCenter.syncIcsUrl(settings.calendarIcsUrl);
    }
    pushSnapshotToUi();
    apiServer.broadcast('snapshot', buildSnapshot());
    return settings;
  });

  ipcMain.handle('bubob:pairing:get', () => auth.createPairingInfo(apiServer.getPort() || settings.serverPort));
  ipcMain.handle('bubob:devices:list', () => auth.getPairedDevices());
  ipcMain.handle('bubob:devices:revoke', (_evt, id: string) => auth.revokeDevice(id));

  ipcMain.handle('bubob:ai:log', (_evt, entry) => {
    const saved = aiTracker.addManualEntry(entry);
    pushSnapshotToUi();
    apiServer.broadcast('ai', aiTracker.getStats());
    return saved;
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

  // File Shelf + Bubob Drop
  ipcMain.handle('bubob:files:pick', async () => {
    if (!mainWindow) return [];
    const res = await dialog.showOpenDialog(mainWindow, {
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
    latestAudio = await winHelper.setMasterVolume(volume, muted);
    pushSnapshotToUi();
    apiServer.broadcast('audio', latestAudio);
    return latestAudio;
  });
  ipcMain.handle('bubob:brightness:set', async (_evt, brightness: number) => {
    latestBrightness = await winHelper.setBrightness(brightness);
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
  ipcMain.handle('bubob:widgets:photo-pick', async () => {
    if (!mainWindow) return widgetData.getState();
    const res = await dialog.showOpenDialog(mainWindow, {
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
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (ignore) mainWindow.setIgnoreMouseEvents(true, { forward: true });
    else mainWindow.setIgnoreMouseEvents(false);
  });

  ipcMain.handle('bubob:window:always-on-top', (_evt, enabled: boolean) => {
    settings.alwaysOnTop = enabled;
    storage.saveSettings(settings);
    mainWindow?.setAlwaysOnTop(enabled, 'screen-saver');
    return enabled;
  });

  ipcMain.handle('bubob:window:snap-top-center', () => {
    if (!mainWindow) return;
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
  aiTracker = new AiTokenTracker(storage, settings);
  lyricsService = new LyricsService();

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
  });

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
  };

  let lastVoiceUiPush = 0;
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
    pomodoro,
    shutdownTimer,
    system: systemAdapter,
    getSettings: () => settings,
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
    onAudioUpdated: (audio) => {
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
      latestBrightness = b;
      pushSnapshotToUi();
    },
    onMediaAction: () => refreshMediaNow(),
    onClientCountChanged: () => {
      pushSnapshotToUi();
    },
  });

  await apiServer.start(settings.serverPort);
  setupIpc();

  mainWindow = createDynamicIslandWindow();
  tray = createTrayIcon();
  syncWidgetOverlayWindow();

  // Global shortcuts: Ask Bubob (Alt+Shift+B & legacy Alt+Shift+N) and Global Mic Mute (Ctrl+Alt+M)
  const openAskOverlay = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.show();
    mainWindow.focus();
    mainWindow.setIgnoreMouseEvents(false);
    mainWindow.webContents.send('bubob:ui:open-ask');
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

  // Polling Loop 1: Active window, Screen Time, Live AI Agents, Reminders (every 2s)
  setInterval(async () => {
    try {
      notificationCenter.tick();
      const win = await winHelper.getActiveWindow();
      const coding = codingTracker.recordSample(win, 2);
      widgetData.recordScreenTime(2, win.idleMs);
      const agents = agentMonitor.poll();
      apiServer.broadcast('coding', coding);
      apiServer.broadcast('agents', agents);
    } catch {
      // win-helper busy/restarting
    }
  }, 2000);

  // Polling Loop 2: Clipboard History Watcher (text, links, Windows Explorer files, images — every 900ms)
  setInterval(() => {
    try {
      if (process.platform === 'win32' && clipboard.has('FileNameW')) {
        const rawBuf = clipboard.readBuffer('FileNameW');
        const filePath = rawBuf.toString('ucs2').replace(/\0+$/, '').trim();
        if (filePath) {
          clipboardHistory.recordText(filePath);
          return;
        }
      }
      const txt = clipboard.readText();
      if (txt && txt.trim()) {
        clipboardHistory.recordText(txt);
      } else {
        const img = clipboard.readImage();
        if (!img.isEmpty()) {
          const resized = img.getSize().width > 420 ? img.resize({ width: 420 }) : img;
          clipboardHistory.recordImageDataUrl(resized.toDataURL());
          // Auto-sync Windows screenshots (Win+Shift+S / PrtSc) to Phone Bubob!
          const pngBuf = img.toPNG();
          if (pngBuf.length > 0 && !screenshotSync.hasHash(pngBuf)) {
            screenshotSync.recordFromBuffer({
              buffer: pngBuf,
              source: 'pc',
              ext: 'png',
              thumbnailDataUrl: makeThumbnailDataUrl(img),
            });
          }
        }
      }
    } catch {
      // ignore clipboard lock contention
    }
  }, 900);

  // Polling Loop 3: Telemetry, Media + Synced Lyrics, Audio, Mic/Call state, System Quick (every 1.5s)
  let tickCount = 0;
  setInterval(async () => {
    tickCount++;
    try {
      const [tel, media] = await Promise.all([
        winHelper.getTelemetry(),
        winHelper.getNowPlaying(),
      ]);
      latestTelemetry = tel;
      latestMedia = media;
      const lyrics = lyricsService.updateForMedia(media);

      if (tickCount % 2 === 1) {
        const micRaw = await winHelper.getMicState();
        latestMic = {
          ...micRaw,
          callStartedAt: micRaw.inUse ? (latestMic.callStartedAt ?? Date.now()) : null,
        };
      }
      if (tickCount % 3 === 1) {
        const [audio, procs, sysQuick] = await Promise.all([
          winHelper.getAudioState(),
          winHelper.getTopProcesses(6),
          winHelper.getSystemQuickState(),
        ]);
        latestAudio = audio;
        latestProcesses = procs;
        latestSystemQuick = { ...sysQuick, focusAssist: latestSystemQuick.focusAssist };
      }
      if (tickCount % 6 === 1) {
        const [bright, devices, waveOuts] = await Promise.all([
          winHelper.getBrightness(),
          winHelper.getAudioDevices(),
          winHelper.listWaveOutDevices(),
        ]);
        latestBrightness = bright;
        latestAudioDevices = devices;
        latestWaveOutDevices = waveOuts;
      }

      pushSnapshotToUi();
      apiServer.broadcast('telemetry', latestTelemetry);
      apiServer.broadcast('media', latestMedia);
      apiServer.broadcast('lyrics', lyrics);
      apiServer.broadcast('mic', latestMic);
    } catch {
      // Ignore transient poll errors
    }
  }, 1500);

  // Polling Loop 4: AI logs & Site Monitors (every 30s)
  setInterval(async () => {
    try {
      const ai = await aiTracker.refreshAsync();
      await widgetData.pingSites();
      pushSnapshotToUi();
      apiServer.broadcast('ai', ai);
    } catch {
      // Ignore
    }
  }, 30_000);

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

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (!mainWindow.isVisible()) mainWindow.show();
      mainWindow.focus();
    }
  });
  app.whenReady().then(() => void bootstrap());
}

app.on('before-quit', () => {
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

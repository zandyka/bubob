import fs from 'fs';
import path from 'path';
import os from 'os';
import {
  AppSettings,
  AiUsageEntry,
  CalendarEventItem,
  ClipboardState,
  CodingDayRecord,
  DEFAULT_BRAND,
  DEFAULT_APPEARANCE,
  DEFAULT_NOTCH_MODULES,
  MeetingNote,
  PairedDevice,
  ReminderItem,
  SyncedScreenshotItem,
  TransferFileItem,
  WidgetsState,
} from '../../shared/types';

function resolveAntigravityTarget(): string {
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const direct = path.join(localAppData, 'Programs', 'Antigravity', 'Antigravity.exe');
  if (fs.existsSync(direct)) return direct;
  return 'antigravity';
}

export const DEFAULT_SETTINGS: AppSettings = {
  brand: { ...DEFAULT_BRAND },
  alwaysOnTop: true,
  autoStart: false,
  autoRetract: true,
  hiddenUntilHover: false,
  dwellHoverMs: 160,
  islandShape: 'notch',
  glassPreset: 'obsidian', // pure black reads as real hardware notch — Bubob's face lives on it
  albumTint: true,
  mediaProgressStyle: 'sleek',
  visualizerStyle: 'rounded',
  showLyrics: true,
  gameStripEnabled: true,
  useMascot: true,
  completionSound: true,
  notchModules: { ...DEFAULT_NOTCH_MODULES },
  appearance: { ...DEFAULT_APPEARANCE },
  agentWorkspaces: [],
  defaultAgentCli: 'antigravity',
  allowPhoneAgentPrompts: false,
  scrcpyPath: '',
  relay: { enabled: false, url: '', anonKey: '' },
  keepAwakeUntil: null,
  prayer: { enabled: true, latitude: null, longitude: null, label: '', method: 'kemenag', leadMinutes: 10 },
  toolkit: { cleanUrls: true, pastePlainHotkey: true, commandBarHotkey: 'Alt+Space', privacyHotkey: 'Control+Alt+P' },
  islandOpacity: 0.78,
  idleThresholdSec: 90,
  autoStandbyIdleMinutes: 0,
  weatherCity: 'Jakarta',
  calendarIcsUrl: '',
  webDrawerBookmarks: [
    { id: 'wd-chatgpt', name: 'ChatGPT', url: 'https://chatgpt.com', kind: 'ai' },
    { id: 'wd-claude', name: 'Claude', url: 'https://claude.ai', kind: 'ai' },
    { id: 'wd-youtube', name: 'YouTube', url: 'https://www.youtube.com', kind: 'media' },
    { id: 'wd-twitch', name: 'Twitch Chat', url: 'https://www.twitch.tv', kind: 'stream' },
    { id: 'wd-github', name: 'GitHub', url: 'https://github.com', kind: 'dev' },
  ],
  trackedProcesses: [
    'code',
    'code - insiders',
    'antigravity',
    'cursor',
    'windsurf',
    'studio64',
    'idea64',
    'webstorm64',
    'pycharm64',
    'rider64',
    'devenv',
    'windowsterminal',
    'wt',
    'powershell',
    'pwsh',
    'cmd',
    'alacritty',
    'wezterm-gui',
    'nvim',
    'sublime_text',
    'zed',
  ],
  enableWakaTimeSync: true,
  wakatimeApiKey: '',
  wakatimeApiUrl: '',
  enableAntigravityParser: true,
  enableGeminiCliParser: true,
  enableClaudeCodeParser: true,
  antigravityQuotaWindowHours: 5,
  antigravityQuotaLimitTokens: 2_000_000,
  antigravityCalibratedRemainingPct: null,
  antigravityCalibratedAt: null,
  antigravityCalibratedBaselineTokens: 0,
  openRouterApiKey: '',
  visionProvider: 'gemini',
  visionApiKey: '',
  visionModel: 'gemini-2.5-flash',
  serverPort: 47821,
  allowArbitraryTerminal: false,
  shortcuts: [
    { id: 'antigravity', name: 'Antigravity', icon: 'antigravity', kind: 'app', target: resolveAntigravityTarget() },
    { id: 'vscode', name: 'VS Code', icon: 'code', kind: 'command', target: 'code' },
    { id: 'terminal', name: 'Terminal', icon: 'terminal', kind: 'app', target: 'wt.exe' },
    { id: 'spotify', name: 'Spotify', icon: 'music', kind: 'url', target: 'spotify:' },
    { id: 'github', name: 'GitHub', icon: 'globe', kind: 'url', target: 'https://github.com' },
    { id: 'explorer', name: 'Explorer', icon: 'folder', kind: 'app', target: 'explorer.exe' },
    { id: 'taskmgr', name: 'Task Manager', icon: 'activity', kind: 'app', target: 'taskmgr.exe' },
  ],
  modelPricingPer1M: {
    'gemini-2.5-pro': { input: 1.25, output: 10.0 },
    'gemini-2.5-flash': { input: 0.15, output: 0.6 },
    'gemini-3-pro': { input: 2.0, output: 12.0 },
    'gemini-3-flash': { input: 0.2, output: 0.8 },
    'claude-sonnet-4': { input: 3.0, output: 15.0 },
    'claude-opus-4': { input: 15.0, output: 75.0 },
    'claude-3-7-sonnet': { input: 3.0, output: 15.0 },
    'claude-3-5-sonnet': { input: 3.0, output: 15.0 },
    'claude-3-5-haiku': { input: 0.8, output: 4.0 },
    'gpt-4o': { input: 2.5, output: 10.0 },
    'gpt-4.1': { input: 2.0, output: 8.0 },
    'o3-mini': { input: 1.1, output: 4.4 },
    default: { input: 1.0, output: 4.0 },
  },
};

export interface PersistedCodingStore {
  days: Record<string, CodingDayRecord>;
}

export interface PersistedAiStore {
  manualEntries: AiUsageEntry[];
}

export interface PersistedProductivityStore {
  reminders: ReminderItem[];
  calendarEvents: CalendarEventItem[];
}

export class LocalStorageService {
  private readonly dataDir: string;

  constructor(dataDir?: string) {
    this.dataDir = dataDir ?? path.join(os.homedir(), '.bubob-widget');
    fs.mkdirSync(this.dataDir, { recursive: true });
  }

  getDataDir(): string {
    return this.dataDir;
  }

  loadSettings(): AppSettings {
    const raw = this.readJson<Partial<AppSettings>>('settings.json', {});
    const shortcuts = Array.isArray(raw.shortcuts) ? [...raw.shortcuts] : [...DEFAULT_SETTINGS.shortcuts];
    if (!shortcuts.some((s) => s.id === 'antigravity')) {
      shortcuts.unshift({
        id: 'antigravity',
        name: 'Antigravity',
        icon: 'antigravity',
        kind: 'app',
        target: resolveAntigravityTarget(),
      });
    }

    const mergedBrand = {
      ...DEFAULT_SETTINGS.brand,
      ...(raw.brand ?? {}),
    };
    // Auto-migrate legacy Nexo default name to Bubob on upgrade
    if (!mergedBrand.appName || mergedBrand.appName === 'Nexo') {
      mergedBrand.appName = 'Bubob';
    }
    if (!mergedBrand.tagline || mergedBrand.tagline === 'Coding Pulse & Remote Hub') {
      mergedBrand.tagline = DEFAULT_BRAND.tagline;
    }

    return {
      ...DEFAULT_SETTINGS,
      ...raw,
      brand: mergedBrand,
      notchModules: {
        ...DEFAULT_NOTCH_MODULES,
        ...(raw.notchModules ?? {}),
      },
      appearance: {
        ...DEFAULT_APPEARANCE,
        ...(raw.appearance ?? {}),
      },
      agentWorkspaces: Array.isArray(raw.agentWorkspaces) ? raw.agentWorkspaces : [],
      relay: { ...DEFAULT_SETTINGS.relay, ...(raw.relay ?? {}) },
      prayer: { ...DEFAULT_SETTINGS.prayer, ...(raw.prayer ?? {}) },
      toolkit: { ...DEFAULT_SETTINGS.toolkit, ...(raw.toolkit ?? {}) },
      modelPricingPer1M: {
        ...DEFAULT_SETTINGS.modelPricingPer1M,
        ...(raw.modelPricingPer1M ?? {}),
      },
      trackedProcesses: Array.isArray(raw.trackedProcesses)
        ? raw.trackedProcesses
        : DEFAULT_SETTINGS.trackedProcesses,
      webDrawerBookmarks: Array.isArray(raw.webDrawerBookmarks) && raw.webDrawerBookmarks.length > 0
        ? raw.webDrawerBookmarks
        : DEFAULT_SETTINGS.webDrawerBookmarks,
      shortcuts,
    };
  }

  saveSettings(settings: AppSettings): void {
    this.writeJson('settings.json', settings);
  }

  loadCodingStore(): PersistedCodingStore {
    return this.readJson<PersistedCodingStore>('coding-sessions.json', { days: {} });
  }

  saveCodingStore(store: PersistedCodingStore): void {
    this.writeJson('coding-sessions.json', store);
  }

  loadAiStore(): PersistedAiStore {
    return this.readJson<PersistedAiStore>('ai-usage.json', { manualEntries: [] });
  }

  saveAiStore(store: PersistedAiStore): void {
    this.writeJson('ai-usage.json', store);
  }

  loadPairedDevices(): PairedDevice[] {
    return this.readJson<PairedDevice[]>('paired-devices.json', []);
  }

  savePairedDevices(devices: PairedDevice[]): void {
    this.writeJson('paired-devices.json', devices);
  }

  loadTransfers(): TransferFileItem[] {
    return this.readJson<TransferFileItem[]>('transfers.json', []);
  }

  saveTransfers(items: TransferFileItem[]): void {
    this.writeJson('transfers.json', items);
  }

  loadClipboardState(): ClipboardState {
    return this.readJson<ClipboardState>('clipboard.json', { items: [], snippets: [] });
  }

  saveClipboardState(state: ClipboardState): void {
    this.writeJson('clipboard.json', state);
  }

  loadProductivityState(): PersistedProductivityStore {
    return this.readJson<PersistedProductivityStore>('productivity.json', {
      reminders: [],
      calendarEvents: [],
    });
  }

  saveProductivityState(state: PersistedProductivityStore): void {
    this.writeJson('productivity.json', state);
  }

  loadWidgetsState(): Partial<WidgetsState> {
    return this.readJson<Partial<WidgetsState>>('widgets.json', {});
  }

  saveWidgetsState(state: WidgetsState): void {
    this.writeJson('widgets.json', state);
  }

  loadMeetings(): MeetingNote[] {
    return this.readJson<MeetingNote[]>('meetings.json', []);
  }

  saveMeetings(items: MeetingNote[]): void {
    this.writeJson('meetings.json', items);
  }

  loadScreenshots(): SyncedScreenshotItem[] {
    return this.readJson<SyncedScreenshotItem[]>('screenshots.json', []);
  }

  saveScreenshots(items: SyncedScreenshotItem[]): void {
    this.writeJson('screenshots.json', items);
  }

  private readJson<T>(filename: string, fallback: T): T {
    const full = path.join(this.dataDir, filename);
    if (!fs.existsSync(full)) return fallback;
    try {
      const content = fs.readFileSync(full, 'utf8');
      return JSON.parse(content) as T;
    } catch {
      return fallback;
    }
  }

  private writeJson(filename: string, data: unknown): void {
    const full = path.join(this.dataDir, filename);
    const tmp = `${full}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, full);
  }
}

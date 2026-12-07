export interface BrandConfig {
  appName: string;
  tagline: string;
  customLogoUrl: string | null;
}

export const DEFAULT_BRAND: BrandConfig = {
  appName: 'Bubob',
  tagline: 'Glass Notch · AI Monitor · Phone Deck',
  customLogoUrl: null,
};

export type IslandShape = 'notch' | 'island';
export type GlassPreset = 'liquid-glass' | 'acrylic' | 'obsidian';
export type MediaProgressStyle = 'sleek' | 'segmented' | 'waveform' | 'pixel' | 'minimal';
export type VisualizerStyle = 'rounded' | 'pixel' | 'wave';

/**
 * Droppy-style "Droplets": every notch capability can be switched off so the
 * top widget stays as quiet as the owner wants. Advanced config lives in the
 * tray Control Center, never inside the notch itself.
 */
export interface NotchModules {
  hoverToExpand: boolean; // NotchPixel-style: resting the pointer opens the card
  liveActivities: boolean; // media / agent / timer / call pills while collapsed
  eyesFollowCursor: boolean; // Bubob's notch eyes glance toward the pointer
  shelf: boolean; // drag-in file shelf inside the notch
  clipboard: boolean; // recent clipboard strip inside the notch
  aiConsole: boolean; // agent log feed + prompt box inside the notch
  monev: boolean; // Monev Helper status + one-tap fill inside the notch
  glances: boolean; // coding / quota / pomodoro chips on the notch home card
  hudVolume: boolean;
  hudBrightness: boolean;
  hudBattery: boolean;
  hudMic: boolean;
  /** Caps Lock on/off pill */
  hudCapsLock: boolean;
  /** Music bars follow the real output level (win-helper peak meter) */
  liveEqualizer: boolean;
  upcomingEvents: boolean; // calendar/reminder heads-up a few minutes before
}

export const DEFAULT_NOTCH_MODULES: NotchModules = {
  hoverToExpand: true,
  liveActivities: true,
  eyesFollowCursor: true,
  shelf: true,
  clipboard: true,
  aiConsole: true,
  monev: true,
  glances: true,
  hudVolume: true,
  hudBrightness: true,
  hudBattery: true,
  hudMic: true,
  hudCapsLock: true,
  liveEqualizer: true,
  upcomingEvents: true,
};

/* ───── Personalization ───── */
export type AccentPalette = 'tungsten' | 'coral' | 'sakura' | 'honey' | 'matcha' | 'lagoon' | 'lilac' | 'ocean' | 'mono';
/** Glassmorphic colour themes — same ids/colours on the phone (`appearance.theme`). */
export type ThemeId = 'obsidian' | 'aurora' | 'sunset' | 'ocean' | 'forest' | 'sakura' | 'lavender' | 'graphite';
export type GlassStrength = 'subtle' | 'medium' | 'vivid';
export type EyeStyle = 'pill' | 'round' | 'pixel';
export type EyeColor = 'snow' | 'cream' | 'accent';
export type NotchScale = 'compact' | 'regular' | 'roomy';
export type StandbyClockStyle = 'serif' | 'stack' | 'analog';

export interface Appearance {
  theme: ThemeId;
  glassStrength: GlassStrength;
  accent: AccentPalette;
  eyeStyle: EyeStyle;
  eyeColor: EyeColor;
  notchScale: NotchScale;
  /** Bubob does little idle antics: glances around, yawns, winks. */
  personality: boolean;
  standbyClock: StandbyClockStyle;
  /** Nudges standby content a few pixels every minute to avoid burn-in. */
  standbyPixelShift: boolean;
  /** Dims standby and warms colors late at night. */
  standbyNightDim: boolean;
}

export const DEFAULT_APPEARANCE: Appearance = {
  theme: 'obsidian',
  glassStrength: 'medium',
  accent: 'tungsten',
  eyeStyle: 'pill',
  eyeColor: 'snow',
  notchScale: 'regular',
  personality: true,
  standbyClock: 'serif',
  standbyPixelShift: true,
  standbyNightDim: true,
};

/* ───── AI agent log feed + headless runs from the notch ───── */
export type AgentCli = 'antigravity' | 'claude_code' | 'codex' | 'gemini';
export type AgentLogKind = 'prompt' | 'text' | 'tool' | 'result' | 'error' | 'status';

export interface AgentLogLine {
  id: string;
  kind: AgentLogKind;
  text: string;
  at: number;
}

export interface VibecodeStep {
  title: string;
  status: 'done' | 'in_progress' | 'pending' | 'failed' | 'skipped';
}

export interface VibecodeDiffLine {
  kind: 'add' | 'del' | 'ctx';
  text: string;
}

export interface VibecodeDiff {
  fileName: string;
  filePath?: string;
  added: number;
  removed: number;
  lines: VibecodeDiffLine[];
}

export interface VibecodeCommand {
  summary: string;
  command: string;
  outputTail: string;
  status: 'running' | 'done' | 'failed';
}

export interface VibecodeProgress {
  agent: AgentKind;
  ideLabel: string;
  project: string;
  status: AgentRunStatus;
  focus: string;
  workedSec: number;
  steps: VibecodeStep[];
  latestDiff: VibecodeDiff | null;
  changedFilesCount: number;
  totalAdded: number;
  totalRemoved: number;
  latestCommand: VibecodeCommand | null;
  latestReply: string;
  updatedAt: number;
}

/** Tail of the most recent live agent session found on disk. */
export interface AgentFeed {
  label: string;
  sessionId: string | null;
  lines: AgentLogLine[];
  vibecode?: VibecodeProgress | null;
}

export interface AgentRun {
  id: string;
  cli: AgentCli;
  prompt: string;
  cwd: string;
  status: 'running' | 'done' | 'error' | 'stopped';
  startedAt: number;
  endedAt: number | null;
  costUsd: number | null;
  lines: AgentLogLine[];
}

export type HudKind = 'volume' | 'brightness' | 'battery' | 'mic' | 'capslock';

export interface HudEvent {
  kind: HudKind;
  value: number; // 0-100
  muted?: boolean;
  charging?: boolean;
  at: number;
}

export interface RecordingState {
  active: boolean;
  startedAt: number | null;
}

export type ControlSection =
  | 'overview'
  | 'agents'
  | 'monev'
  | 'brief'
  | 'widgets'
  | 'clipboard'
  | 'shelf'
  | 'tools'
  | 'phone'
  | 'notch'
  | 'system'
  | 'settings';

export interface ActiveWindowInfo {
  pid: number;
  processName: string;
  exePath: string;
  windowTitle: string;
  idleMs: number;
  timestamp: number;
}

export interface TelemetryData {
  cpuPercent: number;
  ramPercent: number;
  ramUsedGb: number;
  ramTotalGb: number;
  diskPercent: number;
  diskUsedGb: number;
  diskTotalGb: number;
  hasBattery: boolean;
  batteryPercent: number;
  isCharging: boolean;
  netDownKbps: number;
  netUpKbps: number;
  hostname: string;
  uptimeSec: number;
  timestamp: number;
}

export interface ProcessInfo {
  pid: number;
  name: string;
  memMb: number;
}

export interface AudioAppSession {
  pid: number;
  processName: string;
  displayName: string;
  volume: number;
  muted: boolean;
  active: boolean;
}

export interface AudioDeviceItem {
  id: string;
  name: string;
  isDefault: boolean;
  flow: 'output' | 'input';
}

export interface AudioDevicesState {
  outputs: AudioDeviceItem[];
  inputs: AudioDeviceItem[];
}

export interface MicState {
  available: boolean;
  muted: boolean;
  volume: number;
  deviceName: string;
  inUse: boolean;
  activeApps: string[];
  callStartedAt: number | null;
}

export interface WaveOutDevice {
  index: number;
  name: string;
  channels: number;
}

export interface VoiceIntercomState {
  active: boolean;
  speakerName: string;
  level: number;
  gain: number;
  deviceIndex: number;
  startedAt: number | null;
  lastTranscript: string;
}

export interface SystemQuickState {
  powerMode: 'balanced' | 'high_performance' | 'power_saver';
  nightLight: boolean;
  obsRunning: boolean;
  isFullscreen: boolean;
  fullscreenApp: string | null;
  focusAssist: boolean;
  timestamp: number;
}

export interface ColorPickResult {
  x: number;
  y: number;
  r: number;
  g: number;
  b: number;
  hex: string;
  rgb: string;
  hsl: string;
  timestamp: number;
}

export interface AudioState {
  available: boolean;
  masterVolume: number;
  masterMuted: boolean;
  deviceName: string;
  apps: AudioAppSession[];
}

export interface BrightnessState {
  supported: boolean;
  method: string;
  brightness: number;
}

export interface LyricLine {
  timeSec: number;
  text: string;
}

export interface SyncedLyricsState {
  trackKey: string;
  synced: boolean;
  lines: LyricLine[];
  plainLyrics: string;
  activeLineIndex: number;
  activeLineText: string;
  nextLineText: string;
  source: 'lrclib' | 'none';
}

export interface MediaNowPlaying {
  active: boolean;
  isSpotify: boolean;
  sourceApp: string;
  title: string;
  artist: string;
  album: string;
  /** Optional track genre from Windows SMTC or cached lookup, drives Bubob's music avatar. */
  genre?: string;
  status: 'playing' | 'paused' | 'stopped';
  positionSec: number;
  durationSec: number;
  thumbnailDataUrl: string | null;
  timestamp: number;
}

export interface SyncedScreenshotItem {
  id: string;
  name: string;
  source: 'pc' | 'phone';
  sizeBytes: number;
  filePath: string;
  thumbnailDataUrl: string;
  createdAt: number;
}

export interface TransferFileItem {
  id: string;
  name: string;
  sizeBytes: number;
  mimeType: string;
  direction: 'pc_to_phone' | 'phone_to_pc';
  localPath: string;
  createdAt: number;
}

export interface ClipboardItem {
  id: string;
  kind: 'text' | 'link' | 'image' | 'file';
  text: string;
  imageDataUrl?: string | null;
  pinned: boolean;
  createdAt: number;
}

export interface SnippetItem {
  id: string;
  title: string;
  body: string;
  tag: string;
  createdAt: number;
}

export interface ClipboardState {
  items: ClipboardItem[];
  snippets: SnippetItem[];
}

export interface ReminderItem {
  id: string;
  title: string;
  dueAt: number;
  repeat: 'none' | 'daily' | 'weekdays' | 'weekly';
  done: boolean;
  snoozedUntil?: number | null;
  createdAt: number;
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  source: 'agent' | 'reminder' | 'file' | 'mic' | 'voice' | 'api' | 'system';
  createdAt: number;
  read: boolean;
  reminderId?: string;
}

export interface CalendarEventItem {
  id: string;
  title: string;
  startAt: number;
  endAt: number;
  location?: string;
  source: 'local' | 'ics';
}

export interface CustomTileItem {
  id: string;
  label: string;
  value: string;
  color?: string;
  expiresAt?: number | null;
  updatedAt: number;
}

export interface TodoItem {
  id: string;
  text: string;
  done: boolean;
  createdAt: number;
}

export interface WeatherWidgetData {
  city: string;
  tempC: number;
  feelsLikeC: number;
  condition: string;
  weatherCode: number;
  humidity: number;
  windKph: number;
  aqi: number;
  aqiLabel: string;
  sunrise: string;
  sunset: string;
  moonPhase: string;
  updatedAt: number;
}

export interface WorldClockCity {
  id: string;
  label: string;
  timeZone: string;
}

export interface SiteMonitorItem {
  id: string;
  name: string;
  url: string;
  ok: boolean;
  statusCode: number;
  latencyMs: number;
  checkedAt: number;
}

export interface CurrencyRatesData {
  base: string;
  rates: Record<string, number>;
  updatedAt: number;
}

export interface WebDrawerBookmark {
  id: string;
  name: string;
  url: string;
  kind: 'ai' | 'media' | 'stream' | 'dev';
}

export interface WidgetsState {
  todos: TodoItem[];
  quickNote: string;
  weather: WeatherWidgetData | null;
  worldClocks: WorldClockCity[];
  siteMonitors: SiteMonitorItem[];
  currency: CurrencyRatesData;
  photos: string[]; // local file paths or data URLs
  screenTimeSecToday: number;
  overlayEnabled: boolean;
  overlayWidgets: string[];
}

export interface CodingDayRecord {
  date: string; // YYYY-MM-DD
  totalSeconds: number;
  byApp: Record<string, number>;
  byProject: Record<string, number>;
}

export interface WakaTimeSyncStatus {
  configured: boolean;
  source: 'cfg' | 'settings' | 'none';
  syncedAt: number | null;
  todaySeconds: number;
  weekSyncedDays: number;
  error?: string | null;
}

export interface CodingStats {
  isCodingNow: boolean;
  isIdle: boolean;
  activeApp: string | null;
  activeProject: string | null;
  activeWindowTitle: string;
  todaySeconds: number;
  weekSeconds: number;
  streakDays: number;
  byAppToday: Record<string, number>;
  byProjectToday: Record<string, number>;
  last7Days: Array<{ date: string; label: string; seconds: number }>;
  wakatime?: WakaTimeSyncStatus;
}

export type AiSourceType = 'antigravity' | 'gemini_cli' | 'claude_code' | 'openrouter' | 'manual';

export interface AiUsageEntry {
  id: string;
  timestamp: number;
  date: string; // YYYY-MM-DD
  source: AiSourceType;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  costUsd: number;
  estimated: boolean;
  note?: string;
}

export interface AiSourceSummary {
  source: AiSourceType;
  label: string;
  todayTokens: number;
  monthTokens: number;
  todayCostUsd: number;
  monthCostUsd: number;
  estimated: boolean;
  sessionsCount: number;
}

export interface AntigravityQuotaState {
  windowHours: number;
  limitTokens: number;
  usedWindowTokens: number;
  remainingTokens: number;
  remainingPercent: number;
  resetAt: number | null;
  sessionsInWindow: number;
  calibrated: boolean;
  activeModel: string;
}

export interface AiTokenStats {
  todayTokens: number;
  todayInputTokens: number;
  todayOutputTokens: number;
  todayCostUsd: number;
  monthTokens: number;
  monthCostUsd: number;
  sources: AiSourceSummary[];
  recentEntries: AiUsageEntry[];
  antigravityQuota: AntigravityQuotaState;
  lastUpdated: number;
}

export interface MeetingActionItem {
  id: string;
  text: string;
  done: boolean;
  owner?: string;
}

export interface MeetingMemoryRef {
  title: string;
  fileName: string;
  matchedTerms: string[];
}

export interface MemoryIndexStats {
  totalDocs: number;
  lastIndexedAt: number;
  recentTopics: string[];
}

export interface MeetingNote {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  durationSec: number;
  source: 'phone_audio' | 'phone_live' | 'desktop';
  status: 'processing' | 'ready' | 'error';
  transcript: string;
  summary: string;
  keyPoints: string[];
  actionPlan: MeetingActionItem[];
  matchedMemories?: MeetingMemoryRef[];
  audioFilePath?: string | null;
  markdownFilePath?: string | null;
  error?: string;
}

export type PomodoroPhase = 'idle' | 'focus' | 'short_break' | 'long_break';

export interface PomodoroState {
  phase: PomodoroPhase;
  running: boolean;
  remainingSec: number;
  totalSec: number;
  completedFocusCycles: number;
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
}

export type AgentKind = 'antigravity' | 'claude_code' | 'codex' | 'hermes';
export type AgentRunStatus = 'working' | 'waiting_approval' | 'completed' | 'idle';

export interface LiveAgentSession {
  id: string;
  agent: AgentKind;
  label: string;
  project: string;
  status: AgentRunStatus;
  latestSummary: string;
  updatedAt: number;
  vibecode?: VibecodeProgress | null;
}

export interface PendingApprovalItem {
  id: string;
  agent: AgentKind;
  toolName: string;
  title: string;
  detail: string;
  createdAt: number;
}

export type VisionProvider = 'gemini' | 'openrouter' | 'openai' | 'anthropic';

export interface ScreenChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  withScreen: boolean;
  timestamp: number;
  model?: string;
}

export type PowerAction = 'lock' | 'screen_off' | 'wake_screen' | 'sleep' | 'hibernate' | 'shutdown' | 'restart';

export interface MonevReportPreview {
  uraian: string;
  pembelajaran: string;
  kendala: string;
  timestamp?: number;
}

export interface MonevBridgeState {
  connected: boolean;
  todayDate: string;
  submittedToday: boolean;
  lastSubmittedDate: string | null;
  reminderEnabled: boolean;
  todayReminderTime: string;
  autoFallbackEnabled: boolean;
  autoFallbackTime: string;
  autoFallbackAutoSubmit: boolean;
  lastReport: MonevReportPreview | null;
  lastUpdated: number;
}

export interface ShutdownTimerState {
  active: boolean;
  action: PowerAction | null;
  executeAt: number | null;
  remainingSec: number;
}

export interface QuickShortcut {
  id: string;
  name: string;
  icon: string;
  kind: 'app' | 'url' | 'command';
  target: string;
  args?: string;
}

export interface PairedDevice {
  id: string;
  name: string;
  tokenHash: string;
  pairedAt: number;
  lastSeenAt: number;
}

export interface PairingInfo {
  pin: string;
  expiresAt: number;
  host: string;
  allHosts: string[];
  port: number;
  pcName: string;
  qrPayload: string;
  qrDataUrl: string;
  /** True when the QR also carries the internet-relay keys. */
  relayIncluded?: boolean;
}

export interface AppSettings {
  brand: BrandConfig;
  alwaysOnTop: boolean;
  autoStart: boolean;
  autoRetract: boolean;
  hiddenUntilHover: boolean;
  dwellHoverMs: number;
  islandShape: IslandShape;
  glassPreset: GlassPreset;
  albumTint: boolean;
  mediaProgressStyle: MediaProgressStyle;
  visualizerStyle: VisualizerStyle;
  showLyrics: boolean;
  gameStripEnabled: boolean;
  useMascot: boolean;
  completionSound: boolean;
  notchModules: NotchModules;
  appearance: Appearance;
  /** Folders the notch / phone may run Claude Code, Codex or Gemini CLI in. */
  agentWorkspaces: string[];
  defaultAgentCli: AgentCli;
  /** Let the paired phone start headless agent runs (off by default). */
  allowPhoneAgentPrompts: boolean;
  /** Optional full path to scrcpy.exe for phone mirroring; empty = look on PATH. */
  scrcpyPath: string;
  /** Internet relay through the owner's own Supabase project (replaces Tailscale). */
  relay: RelaySettings;
  /** Keep the PC awake (no sleep / screen off). Null = off, number = until ms epoch, 0 = indefinitely. */
  keepAwakeUntil: number | null;
  /** City coordinates for prayer times; filled from the weather city when empty. */
  prayer: PrayerSettings;
  toolkit: ToolkitSettings;
  islandOpacity: number;
  idleThresholdSec: number;
  /** Auto-open Bubob full-screen Standby Lock Display after N idle minutes (0 = off). */
  autoStandbyIdleMinutes: number;
  weatherCity: string;
  calendarIcsUrl: string;
  webDrawerBookmarks: WebDrawerBookmark[];
  trackedProcesses: string[];
  enableWakaTimeSync: boolean;
  wakatimeApiKey: string;
  wakatimeApiUrl: string;
  enableAntigravityParser: boolean;
  enableGeminiCliParser: boolean;
  enableClaudeCodeParser: boolean;
  antigravityQuotaWindowHours: number;
  antigravityQuotaLimitTokens: number;
  antigravityCalibratedRemainingPct: number | null;
  antigravityCalibratedAt: number | null;
  antigravityCalibratedBaselineTokens: number;
  openRouterApiKey: string;
  visionProvider: VisionProvider;
  visionApiKey: string;
  visionModel: string;
  serverPort: number;
  allowArbitraryTerminal: boolean;
  shortcuts: QuickShortcut[];
  modelPricingPer1M: Record<string, { input: number; output: number }>;
}

export interface HubSnapshot {
  pcName: string;
  connectedPhones: number;
  telemetry: TelemetryData;
  topProcesses: ProcessInfo[];
  coding: CodingStats;
  ai: AiTokenStats;
  agents: LiveAgentSession[];
  pendingApprovals: PendingApprovalItem[];
  pomodoro: PomodoroState;
  audio: AudioState;
  audioDevices: AudioDevicesState;
  waveOutDevices: WaveOutDevice[];
  mic: MicState;
  voiceIntercom: VoiceIntercomState;
  systemQuick: SystemQuickState;
  brightness: BrightnessState;
  media: MediaNowPlaying;
  lyrics: SyncedLyricsState;
  files: TransferFileItem[];
  screenshots: SyncedScreenshotItem[];
  standbyActive: boolean;
  dropDir: string;
  clipboard: ClipboardState;
  reminders: ReminderItem[];
  notifications: NotificationItem[];
  calendarEvents: CalendarEventItem[];
  customTiles: CustomTileItem[];
  meetings: MeetingNote[];
  memoryStats: MemoryIndexStats;
  widgets: WidgetsState;
  webDrawerBookmarks: WebDrawerBookmark[];
  lastColorPick: ColorPickResult | null;
  monev: MonevBridgeState;
  shutdownTimer: ShutdownTimerState;
  shortcuts: QuickShortcut[];
  allowArbitraryTerminal: boolean;
  autoRetract: boolean;
  hiddenUntilHover: boolean;
  dwellHoverMs: number;
  islandShape: IslandShape;
  glassPreset: GlassPreset;
  albumTint: boolean;
  mediaProgressStyle: MediaProgressStyle;
  visualizerStyle: VisualizerStyle;
  showLyrics: boolean;
  gameStripEnabled: boolean;
  useMascot: boolean;
  completionSound: boolean;
  notchModules: NotchModules;
  recording: RecordingState;
  appearance: Appearance;
  agentFeed: AgentFeed;
  agentRuns: AgentRun[];
  agentWorkspaces: string[];
  defaultAgentCli: AgentCli;
  relayStatus: RelayStatus;
  keepAwakeUntil: number | null;
  prayer: PrayerTimesState | null;
  timers: TimerItem[];
  downloads: DownloadItem[];
  privacyBlur: boolean;
  brand: BrandConfig;
}

/* ───── Internet relay (Zenith Pocket-style, no Tailscale) ───── */
export interface RelaySettings {
  enabled: boolean;
  url: string; // https://xyz.supabase.co
  anonKey: string; // public anon JWT — never the service_role key
}

export interface RelayStatus {
  configured: boolean;
  state: 'off' | 'connecting' | 'live';
  phoneActive: boolean;
  lastPhoneAt: number | null;
  error: string | null;
}

/* ───── Windows toolkit (Zenith ideas, Windows-native) ───── */
export interface TimerItem {
  id: string;
  label: string;
  durationSec: number;
  remainingSec: number;
  /** ms epoch when it rings; null while paused. */
  endsAt: number | null;
  paused: boolean;
}

export interface DownloadItem {
  name: string;
  sizeBytes: number;
  updatedAt: number;
}

export interface PortItem {
  port: number;
  pid: number;
  process: string;
  address: string;
  protocol: 'TCP';
}

export interface WingetUpdate {
  name: string;
  id: string;
  version: string;
  available: string;
  source: string;
  /** winget shortened the id with "…": we can't target it safely */
  truncated: boolean;
}

export interface WingetState {
  status: 'idle' | 'checking' | 'upgrading' | 'missing';
  items: WingetUpdate[];
  checkedAt: number | null;
  /** package id being upgraded, or 'all' */
  running: string | null;
  message: string;
}

/** Live output level for the notch equalizer, 0..1 */
export interface AudioLevel {
  left: number;
  right: number;
}

export interface CommandResult {
  id: string;
  title: string;
  subtitle?: string;
  group: 'Actions' | 'Apps' | 'Calculator' | 'Web' | 'Clipboard' | 'Snippets' | 'Timers' | 'Ports' | 'AI' | 'Bubob';
  /** lucide icon name hint for the renderer */
  icon?: string;
  /** Value copied/used when the result is chosen (e.g. calculator answer). */
  value?: string;
}

export interface ToolkitSettings {
  /** Strip utm_/fbclid/… from copied links automatically. */
  cleanUrls: boolean;
  /** Ctrl+Alt+V pastes clipboard text without formatting. */
  pastePlainHotkey: boolean;
  commandBarHotkey: string; // Electron accelerator, default Alt+Space
  privacyHotkey: string; // default Control+Alt+P
}

/* ───── Prayer times (Zenith live activity idea, computed offline) ───── */
export type PrayerName = 'fajr' | 'sunrise' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';

export interface PrayerSettings {
  enabled: boolean;
  /** Empty → follow the weather city via geocoding. */
  latitude: number | null;
  longitude: number | null;
  label: string;
  /** Kemenag RI: Fajr 20°, Isha 18° (default). */
  method: 'kemenag' | 'mwl' | 'isna' | 'makkah';
  /** Minutes before each prayer to show the heads-up. */
  leadMinutes: number;
}

export interface PrayerTimesState {
  label: string;
  date: string; // YYYY-MM-DD
  times: Record<PrayerName, number>; // ms epoch
  next: { name: PrayerName; at: number } | null;
}

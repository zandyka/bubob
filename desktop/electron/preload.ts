import { contextBridge, ipcRenderer, webUtils } from 'electron';
import {
  AgentCli,
  AgentRun,
  AppSettings,
  CommandResult,
  PortItem,
  AudioLevel,
  WingetState,
  TimerItem,
  MonevBridgeState,
  CalendarEventItem,
  ClipboardState,
  ColorPickResult,
  ControlSection,
  HubSnapshot,
  HudEvent,
  LiveAgentSession,
  MeetingNote,
  MicState,
  NotificationItem,
  PairedDevice,
  PairingInfo,
  PendingApprovalItem,
  PomodoroPhase,
  PowerAction,
  RecordingState,
  ReminderItem,
  SyncedScreenshotItem,
  TransferFileItem,
  WidgetsState,
} from '../shared/types';
import type { NotchHitRect } from '../shared/hud';

export interface BubobDesktopApi {
  getSnapshot: () => Promise<HubSnapshot>;
  getSettings: () => Promise<AppSettings>;
  updateSettings: (partial: Partial<AppSettings>) => Promise<AppSettings>;
  getPairingInfo: () => Promise<PairingInfo>;
  getPairedDevices: () => Promise<Array<Omit<PairedDevice, 'tokenHash'>>>;
  revokeDevice: (id: string) => Promise<boolean>;
  addManualAiLog: (entry: {
    provider: string;
    model: string;
    inputTokens: number;
    outputTokens: number;
    costUsd?: number;
    note?: string;
  }) => Promise<unknown>;
  refreshAiStats: () => Promise<unknown>;
  syncWakaTime: () => Promise<unknown>;
  calibrateAntigravityQuota: (opts: {
    remainingPercent?: number | null;
    limitTokens?: number;
    windowHours?: number;
  }) => Promise<unknown>;
  // Office Brief / Meeting Notes
  createMeetingFromTranscript: (input: { title?: string; transcript: string; durationSec?: number }) => Promise<MeetingNote>;
  updateMeeting: (
    id: string,
    patch: {
      title?: string;
      transcript?: string;
      summary?: string;
      toggleActionId?: string;
      addActionText?: string;
      resummarize?: boolean;
      pushToTodos?: boolean;
    },
  ) => Promise<MeetingNote | null>;
  deleteMeeting: (id: string) => Promise<boolean>;
  openMeetingNotepad: (id: string) => Promise<boolean>;
  // 2-Way Screenshots & Standby Lock Screen
  copyScreenshot: (id: string) => Promise<boolean>;
  deleteScreenshot: (id: string) => Promise<boolean>;
  openScreenshotsFolder: () => Promise<void>;
  setStandbyMode: (active?: boolean) => Promise<boolean>;
  lockWindowsOs: () => Promise<void>;
  pomodoroAction: (action: 'start' | 'pause' | 'toggle' | 'reset' | 'skip' | 'mode', phase?: PomodoroPhase) => Promise<unknown>;
  mediaControl: (action: 'play_pause' | 'next' | 'prev' | 'stop') => Promise<unknown>;
  resolveApproval: (id: string, decision: 'allow' | 'deny') => Promise<boolean>;
  simulateApproval: () => Promise<PendingApprovalItem>;
  getClaudeHookInstalled: () => Promise<boolean>;
  setClaudeHookInstalled: (install: boolean) => Promise<{ installed: boolean }>;
  askScreen: (question: string, includeScreen: boolean) => Promise<{ answer: string; model: string; provider: string }>;
  ocrClipboardImage: (imageDataUrl: string) => Promise<{ text: string; model: string }>;
  pickFilesToShare: () => Promise<TransferFileItem[]>;
  shareFilePaths: (paths: string[]) => Promise<TransferFileItem[]>;
  getPathForFile: (file: File) => string;
  startFileDrag: (filePaths: string | string[]) => void;
  createQuickQrShare: (fileId: string) => Promise<{ url: string; qrDataUrl: string; expiresAt: number } | null>;
  openFile: (filePath: string) => Promise<void>;
  revealFile: (filePath: string) => Promise<void>;
  openDropFolder: () => Promise<void>;
  removeSharedFile: (id: string) => Promise<boolean>;
  // Clipboard & Snippets
  copyClipboardItem: (id: string) => Promise<boolean>;
  togglePinClipboard: (id: string) => Promise<ClipboardState>;
  deleteClipboardItem: (id: string) => Promise<ClipboardState>;
  clearClipboardHistory: () => Promise<ClipboardState>;
  addSnippet: (input: { title: string; body: string; tag?: string }) => Promise<unknown>;
  deleteSnippet: (id: string) => Promise<ClipboardState>;
  copyTextToClipboard: (text: string) => Promise<boolean>;
  // System Controls, Audio, Mic, Capture
  setMasterVolume: (volume?: number, muted?: boolean) => Promise<unknown>;
  setBrightness: (brightness: number) => Promise<unknown>;
  setDefaultAudioDevice: (deviceId: string) => Promise<unknown>;
  toggleMicMute: (muted?: boolean) => Promise<MicState>;
  setPowerMode: (mode: 'balanced' | 'high_performance' | 'power_saver') => Promise<unknown>;
  openSystemUri: (uri: string) => Promise<unknown>;
  toggleFocusAssist: () => Promise<boolean>;
  pickColor: () => Promise<ColorPickResult>;
  captureScreenshotFile: () => Promise<{ filePath: string; copied: boolean }>;
  getScreenCaptureSourceId: () => Promise<string | null>;
  saveRecordingBuffer: (arrayBuffer: ArrayBuffer, ext?: string) => Promise<{ filePath: string; shared: TransferFileItem | null }>;
  stopVoiceIntercom: () => Promise<void>;
  // Reminders, Notifications & Calendar
  addReminder: (input: { title: string; dueAt: number; repeat?: ReminderItem['repeat'] }) => Promise<ReminderItem[]>;
  completeReminder: (id: string) => Promise<ReminderItem[]>;
  snoozeReminder: (id: string, minutes?: number) => Promise<ReminderItem[]>;
  deleteReminder: (id: string) => Promise<ReminderItem[]>;
  dismissNotification: (id: string) => Promise<NotificationItem[]>;
  clearNotifications: () => Promise<void>;
  addCalendarEvent: (input: { title: string; startAt: number; endAt?: number; location?: string }) => Promise<CalendarEventItem[]>;
  deleteCalendarEvent: (id: string) => Promise<CalendarEventItem[]>;
  syncCalendarIcs: (url: string) => Promise<CalendarEventItem[]>;
  // Widgets & Overlay
  addTodo: (text: string) => Promise<WidgetsState>;
  toggleTodo: (id: string) => Promise<WidgetsState>;
  deleteTodo: (id: string) => Promise<WidgetsState>;
  setQuickNote: (note: string) => Promise<WidgetsState>;
  refreshWeather: (city?: string) => Promise<WidgetsState>;
  pingSites: () => Promise<WidgetsState>;
  addSiteMonitor: (name: string, url: string) => Promise<WidgetsState>;
  removeSiteMonitor: (id: string) => Promise<WidgetsState>;
  addWorldClock: (label: string, timeZone: string) => Promise<WidgetsState>;
  removeWorldClock: (id: string) => Promise<WidgetsState>;
  pickWidgetPhoto: () => Promise<WidgetsState>;
  removeWidgetPhoto: (index: number) => Promise<WidgetsState>;
  setWidgetOverlay: (enabled: boolean, widgets?: string[]) => Promise<WidgetsState>;
  openWebDrawerWindow: (url: string, title?: string) => Promise<void>;
  // Power & Window
  cancelShutdownTimer: () => Promise<unknown>;
  scheduleShutdownTimer: (action: PowerAction, minutes: number) => Promise<unknown>;
  setIgnoreMouseEvents: (ignore: boolean) => void;
  setNotchHitRect: (rect: NotchHitRect) => void;
  onNotchHover: (callback: (hovered: boolean) => void) => () => void;
  onCursorGaze: (callback: (gaze: { x: number; y: number }) => void) => () => void;
  setAlwaysOnTop: (enabled: boolean) => Promise<boolean>;
  snapToTopCenter: () => Promise<void>;
  startWindowDrag: (deltaX: number, deltaY: number) => void;
  quitApp: () => void;
  getCursorOffset: () => Promise<{ dx: number; dy: number }>;
  // AI console (headless Claude Code / Codex / Gemini runs)
  runAgent: (input: { cli: AgentCli; prompt: string; cwd?: string }) => Promise<AgentRun>;
  stopAgentRun: (id: string) => Promise<boolean>;
  onAgentRuns: (callback: (runs: AgentRun[]) => void) => () => void;
  addAgentWorkspace: () => Promise<string[]>;
  removeAgentWorkspace: (dir: string) => Promise<string[]>;
  // Monev Helper
  monevCommand: (action: string, payload?: Record<string, unknown>) => Promise<{ result: unknown; state: MonevBridgeState }>;
  // Phone mirror (scrcpy)
  mirrorPhone: (mode: 'wifi' | 'usb') => Promise<{ ok: boolean; message: string }>;
  getPhoneAddresses: () => Promise<string[]>;
  // Internet relay (Supabase, end-to-end sealed) + Keep Awake
  getRelaySetupSql: () => Promise<string>;
  resetRelayKeys: () => Promise<boolean>;
  checkRelay: (url: string, anonKey: string) => Promise<{ url: string | null; keyProblem: string | null }>;
  setKeepAwake: (minutes: number | null) => Promise<number | null>;
  // Windows toolkit
  commandQuery: (text: string) => Promise<CommandResult[]>;
  commandRun: (id: string, text: string) => Promise<{ ok: boolean; message?: string; stay?: boolean; confirm?: boolean; value?: string }>;
  commandHide: () => void;
  onCommandOpen: (callback: () => void) => () => void;
  startTimer: (minutes: number, label?: string) => Promise<TimerItem>;
  pauseTimer: (id: string, paused: boolean) => Promise<void>;
  cancelTimer: (id: string) => Promise<void>;
  listPorts: () => Promise<PortItem[]>;
  killProcess: (pid: number) => Promise<PortItem[]>;
  setPrivacyBlur: (on?: boolean) => Promise<boolean>;
  // Tray Control Center
  openControlCenter: (section?: ControlSection) => Promise<void>;
  onControlNavigate: (callback: (section: ControlSection) => void) => () => void;
  // Screen recording relay (notch renderer owns the MediaRecorder)
  toggleRecording: () => Promise<void>;
  reportRecordingState: (state: RecordingState) => void;
  onRecordingCommand: (callback: (command: 'start' | 'stop') => void) => () => void;
  // Notch HUD (volume / brightness / battery / mic)
  onHud: (callback: (event: HudEvent) => void) => () => void;
  /** Live output level while music plays; null when it stops. */
  onAudioLevel: (callback: (level: AudioLevel | null) => void) => () => void;
  wingetState: () => Promise<WingetState>;
  wingetCheck: () => Promise<WingetState>;
  wingetUpgrade: (target: string) => Promise<WingetState>;
  onWinget: (callback: (state: WingetState) => void) => () => void;
  onSnapshot: (callback: (snapshot: HubSnapshot) => void) => () => void;
  onIncomingFile: (callback: (file: TransferFileItem) => void) => () => void;
  onAgentCompleted: (callback: (session: LiveAgentSession) => void) => () => void;
  onNotificationAlert: (callback: (notif: NotificationItem) => void) => () => void;
  onIncomingScreenshot: (callback: (shot: SyncedScreenshotItem) => void) => () => void;
  onOpenAskScreen: (callback: () => void) => () => void;
}

export type NexoDesktopApi = BubobDesktopApi;

const api: BubobDesktopApi = {
  getSnapshot: () => ipcRenderer.invoke('bubob:snapshot'),
  getSettings: () => ipcRenderer.invoke('bubob:settings:get'),
  updateSettings: (partial) => ipcRenderer.invoke('bubob:settings:update', partial),
  getPairingInfo: () => ipcRenderer.invoke('bubob:pairing:get'),
  getPairedDevices: () => ipcRenderer.invoke('bubob:devices:list'),
  revokeDevice: (id) => ipcRenderer.invoke('bubob:devices:revoke', id),
  addManualAiLog: (entry) => ipcRenderer.invoke('bubob:ai:log', entry),
  refreshAiStats: () => ipcRenderer.invoke('bubob:ai:refresh'),
  syncWakaTime: () => ipcRenderer.invoke('bubob:coding:sync-wakatime'),
  calibrateAntigravityQuota: (opts) => ipcRenderer.invoke('bubob:ai:calibrate-quota', opts),
  createMeetingFromTranscript: (input) => ipcRenderer.invoke('bubob:meetings:create', input),
  updateMeeting: (id, patch) => ipcRenderer.invoke('bubob:meetings:update', id, patch),
  deleteMeeting: (id) => ipcRenderer.invoke('bubob:meetings:delete', id),
  openMeetingNotepad: (id) => ipcRenderer.invoke('bubob:meetings:open-notepad', id),
  copyScreenshot: (id) => ipcRenderer.invoke('bubob:screenshots:copy', id),
  deleteScreenshot: (id) => ipcRenderer.invoke('bubob:screenshots:delete', id),
  openScreenshotsFolder: () => ipcRenderer.invoke('bubob:screenshots:open-folder'),
  setStandbyMode: (active) => ipcRenderer.invoke('bubob:standby:set', active),
  lockWindowsOs: () => ipcRenderer.invoke('bubob:standby:os-lock'),
  pomodoroAction: (action, phase) => ipcRenderer.invoke('bubob:pomodoro', action, phase),
  mediaControl: (action) => ipcRenderer.invoke('bubob:media:control', action),
  resolveApproval: (id, decision) => ipcRenderer.invoke('bubob:approval:resolve', id, decision),
  simulateApproval: () => ipcRenderer.invoke('bubob:approval:simulate'),
  getClaudeHookInstalled: () => ipcRenderer.invoke('bubob:claude-hook:status'),
  setClaudeHookInstalled: (install) => ipcRenderer.invoke('bubob:claude-hook:set', install),
  askScreen: (question, includeScreen) => ipcRenderer.invoke('bubob:screen-chat', question, includeScreen),
  ocrClipboardImage: (imageDataUrl) => ipcRenderer.invoke('bubob:clipboard:ocr', imageDataUrl),
  pickFilesToShare: () => ipcRenderer.invoke('bubob:files:pick'),
  shareFilePaths: (paths) => ipcRenderer.invoke('bubob:files:sharePaths', paths),
  getPathForFile: (file) => webUtils.getPathForFile(file),
  startFileDrag: (filePaths) => ipcRenderer.send('bubob:files:drag-out', filePaths),
  createQuickQrShare: (fileId) => ipcRenderer.invoke('bubob:files:qr-share', fileId),
  openFile: (filePath) => ipcRenderer.invoke('bubob:files:open', filePath),
  revealFile: (filePath) => ipcRenderer.invoke('bubob:files:reveal', filePath),
  openDropFolder: () => ipcRenderer.invoke('bubob:files:openFolder'),
  removeSharedFile: (id) => ipcRenderer.invoke('bubob:files:remove', id),
  copyClipboardItem: (id) => ipcRenderer.invoke('bubob:clipboard:copy', id),
  togglePinClipboard: (id) => ipcRenderer.invoke('bubob:clipboard:pin', id),
  deleteClipboardItem: (id) => ipcRenderer.invoke('bubob:clipboard:delete', id),
  clearClipboardHistory: () => ipcRenderer.invoke('bubob:clipboard:clear'),
  addSnippet: (input) => ipcRenderer.invoke('bubob:snippet:add', input),
  deleteSnippet: (id) => ipcRenderer.invoke('bubob:snippet:delete', id),
  copyTextToClipboard: (text) => ipcRenderer.invoke('bubob:clipboard:write-text', text),
  setMasterVolume: (volume, muted) => ipcRenderer.invoke('bubob:audio:master', volume, muted),
  setBrightness: (brightness) => ipcRenderer.invoke('bubob:brightness:set', brightness),
  setDefaultAudioDevice: (deviceId) => ipcRenderer.invoke('bubob:audio:device-set', deviceId),
  toggleMicMute: (muted) => ipcRenderer.invoke('bubob:mic:toggle', muted),
  setPowerMode: (mode) => ipcRenderer.invoke('bubob:system:power-mode', mode),
  openSystemUri: (uri) => ipcRenderer.invoke('bubob:system:uri', uri),
  toggleFocusAssist: () => ipcRenderer.invoke('bubob:system:focus-toggle'),
  pickColor: () => ipcRenderer.invoke('bubob:capture:color'),
  captureScreenshotFile: () => ipcRenderer.invoke('bubob:capture:screenshot'),
  getScreenCaptureSourceId: () => ipcRenderer.invoke('bubob:capture:source-id'),
  saveRecordingBuffer: (arrayBuffer, ext) =>
    ipcRenderer.invoke('bubob:capture:save-recording', new Uint8Array(arrayBuffer), ext),
  stopVoiceIntercom: () => ipcRenderer.invoke('bubob:voice:stop'),
  addReminder: (input) => ipcRenderer.invoke('bubob:reminders:add', input),
  completeReminder: (id) => ipcRenderer.invoke('bubob:reminders:complete', id),
  snoozeReminder: (id, minutes) => ipcRenderer.invoke('bubob:reminders:snooze', id, minutes),
  deleteReminder: (id) => ipcRenderer.invoke('bubob:reminders:delete', id),
  dismissNotification: (id) => ipcRenderer.invoke('bubob:notifications:dismiss', id),
  clearNotifications: () => ipcRenderer.invoke('bubob:notifications:clear'),
  addCalendarEvent: (input) => ipcRenderer.invoke('bubob:calendar:add', input),
  deleteCalendarEvent: (id) => ipcRenderer.invoke('bubob:calendar:delete', id),
  syncCalendarIcs: (url) => ipcRenderer.invoke('bubob:calendar:sync-ics', url),
  addTodo: (text) => ipcRenderer.invoke('bubob:widgets:todo-add', text),
  toggleTodo: (id) => ipcRenderer.invoke('bubob:widgets:todo-toggle', id),
  deleteTodo: (id) => ipcRenderer.invoke('bubob:widgets:todo-delete', id),
  setQuickNote: (note) => ipcRenderer.invoke('bubob:widgets:note-set', note),
  refreshWeather: (city) => ipcRenderer.invoke('bubob:widgets:weather-refresh', city),
  pingSites: () => ipcRenderer.invoke('bubob:widgets:sites-ping'),
  addSiteMonitor: (name, url) => ipcRenderer.invoke('bubob:widgets:site-add', name, url),
  removeSiteMonitor: (id) => ipcRenderer.invoke('bubob:widgets:site-remove', id),
  addWorldClock: (label, timeZone) => ipcRenderer.invoke('bubob:widgets:clock-add', label, timeZone),
  removeWorldClock: (id) => ipcRenderer.invoke('bubob:widgets:clock-remove', id),
  pickWidgetPhoto: () => ipcRenderer.invoke('bubob:widgets:photo-pick'),
  removeWidgetPhoto: (index) => ipcRenderer.invoke('bubob:widgets:photo-remove', index),
  setWidgetOverlay: (enabled, widgets) => ipcRenderer.invoke('bubob:widgets:overlay', enabled, widgets),
  openWebDrawerWindow: (url, title) => ipcRenderer.invoke('bubob:web-drawer:open', url, title),
  cancelShutdownTimer: () => ipcRenderer.invoke('bubob:shutdown:cancel'),
  scheduleShutdownTimer: (action, minutes) => ipcRenderer.invoke('bubob:shutdown:schedule', action, minutes),
  setIgnoreMouseEvents: (ignore) => ipcRenderer.send('bubob:window:ignore-mouse', ignore),
  setNotchHitRect: (rect) => ipcRenderer.send('bubob:window:hit-rect', rect),
  onNotchHover: (callback) => {
    const listener = (_evt: Electron.IpcRendererEvent, hovered: boolean) => callback(hovered);
    ipcRenderer.on('bubob:notch:hover', listener);
    return () => ipcRenderer.removeListener('bubob:notch:hover', listener);
  },
  onCursorGaze: (callback) => {
    const listener = (_evt: Electron.IpcRendererEvent, gaze: { x: number; y: number }) => callback(gaze);
    ipcRenderer.on('bubob:cursor-gaze', listener);
    return () => ipcRenderer.removeListener('bubob:cursor-gaze', listener);
  },
  setAlwaysOnTop: (enabled) => ipcRenderer.invoke('bubob:window:always-on-top', enabled),
  snapToTopCenter: () => ipcRenderer.invoke('bubob:window:snap-top-center'),
  startWindowDrag: (dx, dy) => ipcRenderer.send('bubob:window:drag-by', dx, dy),
  quitApp: () => ipcRenderer.send('bubob:app:quit'),
  getCursorOffset: () => ipcRenderer.invoke('bubob:cursor:offset'),
  runAgent: (input) => ipcRenderer.invoke('bubob:agents:run', input),
  stopAgentRun: (id) => ipcRenderer.invoke('bubob:agents:stop', id),
  onAgentRuns: (callback) => {
    const listener = (_evt: Electron.IpcRendererEvent, runs: AgentRun[]) => callback(runs);
    ipcRenderer.on('bubob:agents:runs', listener);
    return () => ipcRenderer.removeListener('bubob:agents:runs', listener);
  },
  addAgentWorkspace: () => ipcRenderer.invoke('bubob:workspaces:add'),
  removeAgentWorkspace: (dir) => ipcRenderer.invoke('bubob:workspaces:remove', dir),
  monevCommand: (action, payload) => ipcRenderer.invoke('bubob:monev:command', action, payload),
  mirrorPhone: (mode) => ipcRenderer.invoke('bubob:phone:mirror', mode),
  getPhoneAddresses: () => ipcRenderer.invoke('bubob:phone:addresses'),
  getRelaySetupSql: () => ipcRenderer.invoke('bubob:relay:sql'),
  resetRelayKeys: () => ipcRenderer.invoke('bubob:relay:reset'),
  checkRelay: (url, anonKey) => ipcRenderer.invoke('bubob:relay:check', url, anonKey),
  setKeepAwake: (minutes) => ipcRenderer.invoke('bubob:keep-awake', minutes),
  commandQuery: (text) => ipcRenderer.invoke('bubob:command:query', text),
  commandRun: (id, text) => ipcRenderer.invoke('bubob:command:run', id, text),
  commandHide: () => ipcRenderer.send('bubob:command:hide'),
  onCommandOpen: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('bubob:command:open', listener);
    return () => ipcRenderer.removeListener('bubob:command:open', listener);
  },
  startTimer: (minutes, label) => ipcRenderer.invoke('bubob:timers:start', minutes, label),
  pauseTimer: (id, paused) => ipcRenderer.invoke('bubob:timers:pause', id, paused),
  cancelTimer: (id) => ipcRenderer.invoke('bubob:timers:cancel', id),
  listPorts: () => ipcRenderer.invoke('bubob:ports:list'),
  killProcess: (pid) => ipcRenderer.invoke('bubob:ports:kill', pid),
  setPrivacyBlur: (on) => ipcRenderer.invoke('bubob:privacy:set', on),
  openControlCenter: (section) => ipcRenderer.invoke('bubob:control:open', section),
  onControlNavigate: (callback) => {
    const listener = (_evt: Electron.IpcRendererEvent, section: ControlSection) => callback(section);
    ipcRenderer.on('bubob:control:navigate', listener);
    return () => ipcRenderer.removeListener('bubob:control:navigate', listener);
  },
  toggleRecording: () => ipcRenderer.invoke('bubob:recording:toggle'),
  reportRecordingState: (state) => ipcRenderer.send('bubob:recording:state', state),
  onRecordingCommand: (callback) => {
    const listener = (_evt: Electron.IpcRendererEvent, command: 'start' | 'stop') => callback(command);
    ipcRenderer.on('bubob:recording:command', listener);
    return () => ipcRenderer.removeListener('bubob:recording:command', listener);
  },
  onAudioLevel: (callback) => {
    const listener = (_: unknown, level: AudioLevel | null) => callback(level);
    ipcRenderer.on('bubob:audio-level', listener);
    return () => ipcRenderer.removeListener('bubob:audio-level', listener);
  },
  wingetState: () => ipcRenderer.invoke('bubob:winget:state'),
  wingetCheck: () => ipcRenderer.invoke('bubob:winget:check'),
  wingetUpgrade: (target) => ipcRenderer.invoke('bubob:winget:upgrade', target),
  onWinget: (callback) => {
    const listener = (_: unknown, state: WingetState) => callback(state);
    ipcRenderer.on('bubob:winget', listener);
    return () => ipcRenderer.removeListener('bubob:winget', listener);
  },
  onHud: (callback) => {
    const listener = (_evt: Electron.IpcRendererEvent, event: HudEvent) => callback(event);
    ipcRenderer.on('bubob:hud', listener);
    return () => ipcRenderer.removeListener('bubob:hud', listener);
  },
  onSnapshot: (callback) => {
    const listener = (_evt: Electron.IpcRendererEvent, snap: HubSnapshot) => callback(snap);
    ipcRenderer.on('bubob:snapshot', listener);
    return () => ipcRenderer.removeListener('bubob:snapshot', listener);
  },
  onIncomingFile: (callback) => {
    const listener = (_evt: Electron.IpcRendererEvent, file: TransferFileItem) => callback(file);
    ipcRenderer.on('bubob:file:incoming', listener);
    return () => ipcRenderer.removeListener('bubob:file:incoming', listener);
  },
  onAgentCompleted: (callback) => {
    const listener = (_evt: Electron.IpcRendererEvent, session: LiveAgentSession) => callback(session);
    ipcRenderer.on('bubob:agent:completed', listener);
    return () => ipcRenderer.removeListener('bubob:agent:completed', listener);
  },
  onNotificationAlert: (callback) => {
    const listener = (_evt: Electron.IpcRendererEvent, notif: NotificationItem) => callback(notif);
    ipcRenderer.on('bubob:notification:alert', listener);
    return () => ipcRenderer.removeListener('bubob:notification:alert', listener);
  },
  onIncomingScreenshot: (callback) => {
    const listener = (_evt: Electron.IpcRendererEvent, shot: SyncedScreenshotItem) => callback(shot);
    ipcRenderer.on('bubob:screenshot:incoming', listener);
    return () => ipcRenderer.removeListener('bubob:screenshot:incoming', listener);
  },
  onOpenAskScreen: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('bubob:ui:open-ask', listener);
    return () => ipcRenderer.removeListener('bubob:ui:open-ask', listener);
  },
};

contextBridge.exposeInMainWorld('bubob', api);
contextBridge.exposeInMainWorld('nexo', api);

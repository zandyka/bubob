import { ActiveWindowInfo, CodingDayRecord, CodingStats, WakaTimeSyncStatus } from '../../shared/types';
import { LocalStorageService, PersistedCodingStore } from './storage';
import type { WakaTimeSyncResult } from './wakatimeService';

const APP_DISPLAY_NAMES: Record<string, string> = {
  code: 'VS Code',
  'code - insiders': 'VS Code Insiders',
  antigravity: 'Antigravity',
  cursor: 'Cursor',
  windsurf: 'Windsurf',
  studio64: 'Android Studio',
  idea64: 'IntelliJ IDEA',
  webstorm64: 'WebStorm',
  pycharm64: 'PyCharm',
  rider64: 'Rider',
  devenv: 'Visual Studio',
  windowsterminal: 'Windows Terminal',
  wt: 'Windows Terminal',
  powershell: 'PowerShell',
  pwsh: 'PowerShell',
  cmd: 'Command Prompt',
  alacritty: 'Alacritty',
  'wezterm-gui': 'WezTerm',
  nvim: 'Neovim',
  sublime_text: 'Sublime Text',
  zed: 'Zed',
};

export function formatLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function extractProjectName(windowTitle: string, processName: string): string | null {
  const title = windowTitle.trim();
  if (!title) return null;

  const lowerProc = processName.toLowerCase();
  if (
    lowerProc.includes('code') ||
    lowerProc.includes('cursor') ||
    lowerProc.includes('windsurf') ||
    lowerProc.includes('antigravity')
  ) {
    // Typical title: "file.tsx - project-name - Visual Studio Code" or "file.tsx — project-name — Antigravity"
    const segments = title.split(/\s+[-—–]\s+/).map((s) => s.trim()).filter(Boolean);
    if (segments.length >= 3) {
      return segments[segments.length - 2];
    }
    if (segments.length === 2) {
      return segments[0];
    }
  }

  if (lowerProc.includes('studio') || lowerProc.includes('idea') || lowerProc.includes('webstorm') || lowerProc.includes('pycharm')) {
    // Typical JetBrains title: "project-name – file.kt"
    const segments = title.split(/\s+[-—–]\s+/).map((s) => s.trim()).filter(Boolean);
    if (segments.length >= 1) return segments[0];
  }

  if (lowerProc === 'windowsterminal' || lowerProc === 'wt' || lowerProc === 'pwsh' || lowerProc === 'powershell') {
    const cleaned = title.replace(/^Administrator:\s*/i, '').trim();
    const parts = cleaned.split(/[\\/]/).filter(Boolean);
    if (parts.length > 0) {
      return parts[parts.length - 1].slice(0, 32);
    }
  }

  return null;
}

export class CodingTracker {
  private store: PersistedCodingStore;
  private trackedSet: Set<string>;
  private idleThresholdMs: number;
  private isCodingNow = false;
  private isIdle = false;
  private activeApp: string | null = null;
  private activeProject: string | null = null;
  private activeWindowTitle = '';
  private dirty = false;
  private lastFlushAt = Date.now();
  private wakatimeStatus: WakaTimeSyncStatus = {
    configured: false,
    source: 'none',
    syncedAt: null,
    todaySeconds: 0,
    weekSyncedDays: 0,
    error: null,
  };

  constructor(
    private readonly storage: LocalStorageService,
    trackedProcesses: string[],
    idleThresholdSec = 90,
  ) {
    this.store = storage.loadCodingStore();
    this.trackedSet = new Set(trackedProcesses.map((p) => p.toLowerCase().replace(/\.exe$/i, '')));
    this.idleThresholdMs = Math.max(15, idleThresholdSec) * 1000;
  }

  updateConfig(trackedProcesses: string[], idleThresholdSec: number): void {
    this.trackedSet = new Set(trackedProcesses.map((p) => p.toLowerCase().replace(/\.exe$/i, '')));
    this.idleThresholdMs = Math.max(15, idleThresholdSec) * 1000;
  }

  recordSample(win: ActiveWindowInfo, deltaSeconds: number, now = new Date()): CodingStats {
    const procKey = win.processName.trim().toLowerCase().replace(/\.exe$/i, '');
    const isIdle = win.idleMs >= this.idleThresholdMs;
    const isDevApp = procKey.length > 0 && this.trackedSet.has(procKey);

    this.isIdle = isIdle;
    this.activeWindowTitle = win.windowTitle ?? '';
    this.isCodingNow = isDevApp && !isIdle;

    if (this.isCodingNow && deltaSeconds > 0) {
      const displayApp = APP_DISPLAY_NAMES[procKey] ?? win.processName;
      const project = extractProjectName(win.windowTitle, procKey);
      this.activeApp = displayApp;
      this.activeProject = project;

      const dateKey = formatLocalDateKey(now);
      const day = this.ensureDay(dateKey);
      day.totalSeconds += deltaSeconds;
      day.byApp[displayApp] = (day.byApp[displayApp] ?? 0) + deltaSeconds;
      if (project) {
        day.byProject[project] = (day.byProject[project] ?? 0) + deltaSeconds;
      }
      this.dirty = true;

      if (Date.now() - this.lastFlushAt >= 15_000) {
        this.flush();
      }
    } else if (!isDevApp) {
      this.activeApp = null;
      this.activeProject = null;
    }

    return this.getStats(now);
  }

  /**
   * Non-destructively merges WakaTime coding totals, projects, and editors into the local store
   * using Math.max per day so coding tracked on other laptops/IDEs always syncs cleanly without
   * ever erasing locally tracked time.
   */
  mergeWakaTimeSync(result: WakaTimeSyncResult, now = new Date()): CodingStats {
    this.wakatimeStatus = { ...result.status };
    let changed = false;

    for (const remote of result.days) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(remote.date)) continue;
      const day = this.ensureDay(remote.date);
      if (remote.totalSeconds > day.totalSeconds) {
        day.totalSeconds = remote.totalSeconds;
        changed = true;
      }
      for (const [app, secs] of Object.entries(remote.byApp)) {
        if (secs > (day.byApp[app] ?? 0)) {
          day.byApp[app] = secs;
          changed = true;
        }
      }
      for (const [proj, secs] of Object.entries(remote.byProject)) {
        if (secs > (day.byProject[proj] ?? 0)) {
          day.byProject[proj] = secs;
          changed = true;
        }
      }
    }

    if (changed) {
      this.dirty = true;
      this.flush();
    }

    return this.getStats(now);
  }

  flush(): void {
    if (!this.dirty) return;
    this.storage.saveCodingStore(this.store);
    this.dirty = false;
    this.lastFlushAt = Date.now();
  }

  getStats(now = new Date()): CodingStats {
    const todayKey = formatLocalDateKey(now);
    const todayRec = this.store.days[todayKey];

    const last7Days: Array<{ date: string; label: string; seconds: number }> = [];
    const dayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    let weekSeconds = 0;

    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = formatLocalDateKey(d);
      const secs = Math.round(this.store.days[key]?.totalSeconds ?? 0);
      weekSeconds += secs;
      last7Days.push({
        date: key,
        label: dayLabels[d.getDay()],
        seconds: secs,
      });
    }

    const streakDays = this.computeStreak(now);

    return {
      isCodingNow: this.isCodingNow,
      isIdle: this.isIdle,
      activeApp: this.activeApp,
      activeProject: this.activeProject,
      activeWindowTitle: this.activeWindowTitle,
      todaySeconds: Math.round(todayRec?.totalSeconds ?? 0),
      weekSeconds,
      streakDays,
      byAppToday: { ...(todayRec?.byApp ?? {}) },
      byProjectToday: { ...(todayRec?.byProject ?? {}) },
      last7Days,
      wakatime: { ...this.wakatimeStatus },
    };
  }

  private computeStreak(now: Date): number {
    let streak = 0;
    const cursor = new Date(now);
    // Allow streak to continue if today has >= 60s or yesterday had >= 60s.
    const todaySecs = this.store.days[formatLocalDateKey(cursor)]?.totalSeconds ?? 0;
    if (todaySecs < 60) {
      cursor.setDate(cursor.getDate() - 1);
    }

    while (true) {
      const key = formatLocalDateKey(cursor);
      const secs = this.store.days[key]?.totalSeconds ?? 0;
      if (secs >= 60) {
        streak++;
        cursor.setDate(cursor.getDate() - 1);
      } else {
        break;
      }
    }

    return streak;
  }

  private ensureDay(dateKey: string): CodingDayRecord {
    if (!this.store.days[dateKey]) {
      this.store.days[dateKey] = {
        date: dateKey,
        totalSeconds: 0,
        byApp: {},
        byProject: {},
      };
    }
    return this.store.days[dateKey];
  }
}

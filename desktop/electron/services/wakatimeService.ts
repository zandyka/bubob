import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AppSettings, WakaTimeSyncStatus } from '../../shared/types';
import { formatLocalDateKey } from './codingTracker';

export interface WakaTimeDaySummary {
  date: string; // YYYY-MM-DD
  totalSeconds: number;
  byApp: Record<string, number>;
  byProject: Record<string, number>;
}

export interface WakaTimeSyncResult {
  status: WakaTimeSyncStatus;
  days: WakaTimeDaySummary[];
}

export interface ParsedWakaTimeCfg {
  apiKey: string;
  apiUrl: string;
}

const DEFAULT_WAKATIME_API_URL = 'https://api.wakatime.com/api/v1';

/** Parse INI-style `~/.wakatime.cfg` for `api_key` and optional `api_url`. */
export function parseWakaTimeCfg(raw: string): ParsedWakaTimeCfg {
  let inSettings = true;
  let apiKey = '';
  let apiUrl = '';

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith(';')) continue;
    const secMatch = /^\[(.+)\]$/.exec(line);
    if (secMatch) {
      inSettings = secMatch[1].trim().toLowerCase() === 'settings';
      continue;
    }
    if (!inSettings) continue;
    const kv = /^([a-zA-Z0-9_]+)\s*=\s*(.+)$/.exec(line);
    if (!kv) continue;
    const k = kv[1].trim().toLowerCase();
    const v = kv[2].trim();
    if (k === 'api_key' && v) apiKey = v;
    if (k === 'api_url' && v) apiUrl = v;
  }

  return { apiKey, apiUrl };
}

function normalizeApiUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_WAKATIME_API_URL;
  // `~/.wakatime.cfg` sometimes stores `https://api.wakatime.com/api/v1` or a Wakapi base URL
  return trimmed;
}

function mapNamedTotals(list: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!Array.isArray(list)) return out;
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as { name?: unknown; total_seconds?: unknown };
    const name = typeof obj.name === 'string' ? obj.name.trim() : '';
    const secs = typeof obj.total_seconds === 'number' ? Math.round(obj.total_seconds) : 0;
    if (name && secs > 0) {
      out[name] = Math.max(out[name] ?? 0, secs);
    }
  }
  return out;
}

function parseSummaryEntry(entry: unknown, fallbackDate: string): WakaTimeDaySummary | null {
  if (!entry || typeof entry !== 'object') return null;
  const obj = entry as {
    grand_total?: { total_seconds?: number };
    range?: { date?: string };
    editors?: unknown;
    projects?: unknown;
  };
  const totalSeconds = Math.max(0, Math.round(Number(obj.grand_total?.total_seconds ?? 0)));
  const rawDate = typeof obj.range?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.range.date)
    ? obj.range.date
    : fallbackDate;
  return {
    date: rawDate,
    totalSeconds,
    byApp: mapNamedTotals(obj.editors),
    byProject: mapNamedTotals(obj.projects),
  };
}

export class WakaTimeService {
  private readonly cfgPath: string;
  private readonly fetchFn: typeof fetch;
  private lastStatus: WakaTimeSyncStatus = {
    configured: false,
    source: 'none',
    syncedAt: null,
    todaySeconds: 0,
    weekSyncedDays: 0,
    error: null,
  };

  constructor(cfgPath?: string, fetchFn: typeof fetch = fetch) {
    this.cfgPath = cfgPath ?? path.join(os.homedir(), '.wakatime.cfg');
    this.fetchFn = fetchFn;
  }

  getStatus(): WakaTimeSyncStatus {
    return { ...this.lastStatus };
  }

  resolveCredentials(settings: Pick<AppSettings, 'wakatimeApiKey' | 'wakatimeApiUrl'>): {
    apiKey: string;
    apiUrl: string;
    source: 'cfg' | 'settings' | 'none';
  } {
    const manualKey = (settings.wakatimeApiKey || '').trim();
    const manualUrl = (settings.wakatimeApiUrl || '').trim();
    if (manualKey) {
      return {
        apiKey: manualKey,
        apiUrl: normalizeApiUrl(manualUrl),
        source: 'settings',
      };
    }
    try {
      if (fs.existsSync(this.cfgPath)) {
        const parsed = parseWakaTimeCfg(fs.readFileSync(this.cfgPath, 'utf8'));
        if (parsed.apiKey) {
          return {
            apiKey: parsed.apiKey,
            apiUrl: normalizeApiUrl(manualUrl || parsed.apiUrl),
            source: 'cfg',
          };
        }
      }
    } catch {
      // ignore unreadable cfg
    }
    return { apiKey: '', apiUrl: DEFAULT_WAKATIME_API_URL, source: 'none' };
  }

  async sync(
    settings: Pick<AppSettings, 'enableWakaTimeSync' | 'wakatimeApiKey' | 'wakatimeApiUrl'>,
    now = new Date(),
  ): Promise<WakaTimeSyncResult> {
    const creds = this.resolveCredentials(settings);
    if (!settings.enableWakaTimeSync || !creds.apiKey) {
      this.lastStatus = {
        configured: Boolean(creds.apiKey),
        source: creds.source,
        syncedAt: this.lastStatus.syncedAt,
        todaySeconds: this.lastStatus.todaySeconds,
        weekSyncedDays: this.lastStatus.weekSyncedDays,
        error: null,
      };
      return { status: this.getStatus(), days: [] };
    }

    const authHeader = creds.apiKey.startsWith('Bearer ')
      ? creds.apiKey
      : `Basic ${Buffer.from(creds.apiKey).toString('base64')}`;
    const headers: Record<string, string> = {
      Authorization: authHeader,
      'User-Agent': 'wakatime/v1.102.0 (bubob-desktop)',
      Accept: 'application/json',
    };

    const todayKey = formatLocalDateKey(now);
    const startDate = new Date(now);
    startDate.setDate(now.getDate() - 6);
    const startKey = formatLocalDateKey(startDate);

    const daysByDate = new Map<string, WakaTimeDaySummary>();
    let todaySeconds = 0;
    let error: string | null = null;

    // 1) Always fetch `/users/current/status_bar/today` — works with standard `~/.wakatime.cfg` plugin API keys!
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const res = await this.fetchFn(`${creds.apiUrl}/users/current/status_bar/today`, {
          headers,
          signal: controller.signal,
        });
        if (res.ok) {
          const json = (await res.json()) as { data?: unknown };
          const parsed = parseSummaryEntry(json?.data, todayKey);
          if (parsed) {
            todaySeconds = parsed.totalSeconds;
            daysByDate.set(parsed.date, parsed);
          }
        } else if (res.status === 401) {
          error = 'WakaTime API key tidak valid (401)';
        } else {
          error = `WakaTime status ${res.status}`;
        }
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      error = err instanceof Error ? err.message : 'Gagal menghubungi WakaTime';
    }

    // 2) Opportunistically try 7-day summaries (succeeds on OAuth tokens & Wakapi; gracefully skips 403 plugin-key restriction)
    if (!error) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        try {
          const res = await this.fetchFn(
            `${creds.apiUrl}/users/current/summaries?start=${encodeURIComponent(startKey)}&end=${encodeURIComponent(todayKey)}`,
            { headers, signal: controller.signal },
          );
          if (res.ok) {
            const json = (await res.json()) as { data?: unknown[] };
            if (Array.isArray(json?.data)) {
              for (const row of json.data) {
                const parsed = parseSummaryEntry(row, todayKey);
                if (!parsed) continue;
                const prev = daysByDate.get(parsed.date);
                if (!prev || parsed.totalSeconds >= prev.totalSeconds) {
                  daysByDate.set(parsed.date, parsed);
                }
                if (parsed.date === todayKey) {
                  todaySeconds = Math.max(todaySeconds, parsed.totalSeconds);
                }
              }
            }
          }
        } finally {
          clearTimeout(timer);
        }
      } catch {
        // Silent fallback: status_bar/today already succeeded
      }
    }

    const days = [...daysByDate.values()].sort((a, b) => a.date.localeCompare(b.date));
    this.lastStatus = {
      configured: true,
      source: creds.source,
      syncedAt: error ? this.lastStatus.syncedAt : Date.now(),
      todaySeconds,
      weekSyncedDays: days.length,
      error,
    };

    return { status: this.getStatus(), days };
  }
}
